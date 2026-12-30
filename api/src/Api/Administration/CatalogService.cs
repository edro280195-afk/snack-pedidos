using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Common;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Catalog;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Photos;

namespace SnackPedidos.Api.Administration;

/// <summary>Menú del negocio activo. Nada se borra: lo que deja de venderse se desactiva y los pedidos viejos lo conservan.</summary>
public sealed class CatalogService(AppDbContext db, CurrentAccess access, PhotoStorage photos)
{
    private const int MaxGroupsPerProduct = 10;

    public Task<AdminCatalog> ReadAsync(CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                var categories = await db.Set<Category>()
                    .OrderBy(category => category.SortOrder).ThenBy(category => category.Name)
                    .Select(category => new AdminCategory(category.Id, category.Name, category.ArtKey, category.Active))
                    .ToListAsync(token);
                var links = (await db.Set<ProductOptionGroup>().AsNoTracking()
                    .OrderBy(link => link.SortOrder)
                    .ToListAsync(token)).ToLookup(link => link.ProductId, link => link.OptionGroupId);
                var products = await (
                    from product in db.Set<Product>().AsNoTracking()
                    join photo in db.Set<Photo>() on product.PhotoId equals photo.Id into found
                    from photo in found.DefaultIfEmpty()
                    orderby product.SortOrder, product.Name
                    select new { Product = product, Color = photo == null ? null : photo.DominantColor }).ToListAsync(token);
                var options = (await db.Set<OptionItem>().AsNoTracking()
                    .Where(option => option.Active)
                    .OrderBy(option => option.SortOrder)
                    .ToListAsync(token)).ToLookup(option => option.OptionGroupId);
                var groups = await db.Set<OptionGroup>().AsNoTracking().OrderBy(group => group.Name).ToListAsync(token);
                return new AdminCatalog(
                    photos.PublicFolder(access.BusinessId),
                    categories,
                    [
                        .. products.Select(row => new AdminProduct(
                            row.Product.Id,
                            row.Product.CategoryId,
                            row.Product.Name,
                            row.Product.BasePrice,
                            row.Product.Cost,
                            row.Product.PhotoId,
                            row.Color,
                            row.Product.Available,
                            row.Product.Active,
                            [.. links[row.Product.Id]])),
                    ],
                    [
                        .. groups.Select(group => new AdminOptionGroup(
                            group.Id,
                            group.Name,
                            group.Kind,
                            group.MaxSelect,
                            group.Active,
                            [
                                .. options[group.Id].Select(option =>
                                    new AdminOption(option.Id, option.Name, option.PriceDelta, option.IsDefault)),
                            ])),
                    ]);
            },
            cancellationToken);

    /// <summary>Llena un menú vacío. Con algo ya escrito no hace nada, para no revolver lo de la tienda.</summary>
    public Task<IResult> UseTemplateAsync(CancellationToken cancellationToken) =>
        SaveAsync(
            async token =>
            {
                if (await db.Set<Category>().AnyAsync(token) || await db.Set<OptionGroup>().AnyAsync(token))
                {
                    return Problems.Conflict("menu_not_empty", "Tu menú ya tiene algo. La plantilla es para empezar de cero.");
                }

                MenuTemplate.Snack.AddTo(db);
                await db.Set<Business>().ExecuteUpdateAsync(set => set.SetProperty(business => business.HasSamplePrices, true), token);
                return Results.NoContent();
            },
            cancellationToken);

    public Task<IResult> SaveCategoryAsync(Guid? id, SaveCategoryRequest request, CancellationToken cancellationToken) =>
        SaveAsync(
            async token =>
            {
                if (CatalogRules.FindProblem(request.Name) is { } problem)
                {
                    return Problems.Invalid(problem);
                }

                if (!CategoryArt.Keys.Contains(request.ArtKey))
                {
                    return Problems.Invalid("Elige un dibujo.");
                }

                var category = await FindOrAddAsync(
                    id,
                    async () => new Category
                    {
                        Name = request.Name,
                        ArtKey = request.ArtKey,
                        SortOrder = await db.Set<Category>().MaxAsync(entity => (int?)entity.SortOrder, token) + 1 ?? 0,
                    },
                    token);
                if (category is null)
                {
                    return Problems.NotFound("No encontramos esa categoría");
                }

                if (!request.Active
                    && await db.Set<Product>().CountAsync(product => product.CategoryId == category.Id && product.Active, token) is > 0 and var inside)
                {
                    return Problems.Conflict(
                        "category_in_use", $"Tiene {inside} {(inside == 1 ? "producto" : "productos")}. Muévelos o quítalos primero.");
                }

                category.Name = request.Name.Trim();
                category.ArtKey = request.ArtKey;
                category.Active = request.Active;
                return Answer(id, category.Id);
            },
            cancellationToken);

    public Task<IResult> SaveProductAsync(Guid? id, SaveProductRequest request, CancellationToken cancellationToken) =>
        SaveAsync(
            async token =>
            {
                if ((CatalogRules.FindProblem(request.Name)
                        ?? CatalogRules.FindPriceProblem(request.BasePrice)
                        ?? CatalogRules.FindCostProblem(request.Cost)) is { } problem)
                {
                    return Problems.Invalid(problem);
                }

                var category = await db.Set<Category>().SingleOrDefaultAsync(entity => entity.Id == request.CategoryId, token);
                if (category is null)
                {
                    return Problems.NotFound("No encontramos esa categoría");
                }

                if (request.Active && !category.Active)
                {
                    return Problems.Invalid("Esa categoría ya no se usa. Elige otra.");
                }

                var groupIds = request.OptionGroupIds.Distinct().ToList();
                if (groupIds.Count > MaxGroupsPerProduct)
                {
                    return Problems.Invalid($"Un producto lleva hasta {MaxGroupsPerProduct} grupos de opciones.");
                }

                if (await db.Set<OptionGroup>().CountAsync(group => groupIds.Contains(group.Id), token) != groupIds.Count)
                {
                    return Problems.NotFound("No encontramos esas opciones");
                }

                if (request.PhotoId is { } photoId && !await IsReadyAsync(photoId, token))
                {
                    return Problems.NotFound("No encontramos esa foto");
                }

                var product = await FindOrAddAsync(
                    id, async () => new Product { Name = request.Name, SortOrder = await NextPositionAsync(category.Id, token) }, token);
                if (product is null)
                {
                    return Problems.NotFound("No encontramos ese producto");
                }

                if (id is not null && product.CategoryId != category.Id)
                {
                    product.SortOrder = await NextPositionAsync(category.Id, token);
                }

                product.CategoryId = category.Id;
                product.Name = request.Name.Trim();
                product.BasePrice = request.BasePrice;
                product.Cost = request.Cost;
                product.PhotoId = request.PhotoId;
                product.Available = request.Available ?? product.Available;
                product.Active = request.Active;
                await LinkGroupsAsync(product.Id, groupIds, token);
                return Answer(id, product.Id);
            },
            cancellationToken);

    /// <summary>Solo la foto. Es lo que usa la carga en grupo, para no tocar nada más del producto.</summary>
    public Task<IResult> SetPhotoAsync(Guid id, Guid? photoId, CancellationToken cancellationToken) =>
        SaveAsync(
            async token =>
            {
                if (photoId is { } chosen && !await IsReadyAsync(chosen, token))
                {
                    return Problems.NotFound("No encontramos esa foto");
                }

                if (await db.Set<Product>().SingleOrDefaultAsync(entity => entity.Id == id, token) is not { } product)
                {
                    return Problems.NotFound("No encontramos ese producto");
                }

                product.PhotoId = photoId;
                return Results.NoContent();
            },
            cancellationToken);

    /// <summary>Lo mismo que hace el mostrador con "Agotado".</summary>
    public Task<IResult> SetAvailableAsync(Guid id, bool available, CancellationToken cancellationToken) =>
        SaveAsync(
            async token =>
            {
                if (await db.Set<Product>().SingleOrDefaultAsync(entity => entity.Id == id, token) is not { } product)
                {
                    return Problems.NotFound("No encontramos ese producto");
                }

                product.Available = available;
                return Results.NoContent();
            },
            cancellationToken);

    public Task<IResult> SaveOptionGroupAsync(Guid? id, SaveOptionGroupRequest request, CancellationToken cancellationToken) =>
        SaveAsync(
            async token =>
            {
                List<OptionDraft> drafts = [.. request.Options.Select(option => new OptionDraft(option.Name, option.PriceDelta, option.IsDefault))];
                if ((CatalogRules.FindProblem(request.Name) ?? CatalogRules.FindProblem(request.Kind, request.MaxSelect, drafts)) is { } problem)
                {
                    return Problems.Invalid(problem);
                }

                var group = await FindOrAddAsync(id, () => Task.FromResult(new OptionGroup { Name = request.Name }), token);
                if (group is null)
                {
                    return Problems.NotFound("No encontramos esas opciones");
                }

                var current = await db.Set<OptionItem>().Where(option => option.OptionGroupId == group.Id).ToDictionaryAsync(option => option.Id, token);
                var kept = request.Options.Select(option => option.Id).OfType<Guid>().ToHashSet();
                if (kept.Count != request.Options.Count(option => option.Id is not null) || kept.Any(option => !current.ContainsKey(option)))
                {
                    return Problems.NotFound("No encontramos esa opción");
                }

                group.Name = request.Name.Trim();
                group.Kind = request.Kind;
                (group.MinSelect, group.MaxSelect) = CatalogRules.Limits(request.Kind, request.MaxSelect, request.Options.Count);
                group.Active = request.Active;
                foreach (var removed in current.Values.Where(option => !kept.Contains(option.Id)))
                {
                    removed.Active = false;
                }

                var copies = new Dictionary<Guid, Guid>();
                foreach (var (draft, position) in request.Options.Select((option, index) => (option, index)))
                {
                    var option = draft.Id is { } known ? current[known] : db.Add(new OptionItem { OptionGroupId = group.Id, Name = draft.Name }).Entity;
                    option.Name = draft.Name.Trim();
                    option.PriceDelta = draft.PriceDelta;
                    option.IsDefault = draft.IsDefault;
                    option.SortOrder = position;
                    option.Active = true;
                    if (draft is { Id: null, CopyOf: { } original })
                    {
                        copies[option.Id] = original;
                    }
                }

                await CopyRecipesAsync(copies, token);

                return Answer(id, group.Id);
            },
            cancellationToken);

    public Task<IResult> SortCategoriesAsync(IReadOnlyList<Guid> ids, CancellationToken cancellationToken) =>
        SortAsync(db.Set<Category>(), ids, (category, position) => category.SortOrder = position, cancellationToken);

    /// <param name="ids">Los productos de una categoría, en su nuevo orden.</param>
    public Task<IResult> SortProductsAsync(IReadOnlyList<Guid> ids, CancellationToken cancellationToken) =>
        SortAsync(db.Set<Product>(), ids, (product, position) => product.SortOrder = position, cancellationToken);

    private static IResult Answer(Guid? requested, Guid saved) => requested is null ? Results.Ok(new CreatedResponse(saved)) : Results.NoContent();

    private Task<IResult> SortAsync<T>(IQueryable<T> all, IReadOnlyList<Guid> ids, Action<T, int> place, CancellationToken cancellationToken)
        where T : BusinessEntity =>
        SaveAsync(
            async token =>
            {
                var found = await all.Where(entity => ids.Contains(entity.Id)).ToDictionaryAsync(entity => entity.Id, token);
                if (ids.Count == 0 || found.Count != ids.Count)
                {
                    return Problems.NotFound("El menú cambió. Vuelve a abrirlo.");
                }

                foreach (var (id, position) in ids.Select((id, index) => (id, index)))
                {
                    place(found[id], position);
                }

                return Results.NoContent();
            },
            cancellationToken);

    /// <summary>Guarda solo si todo salió bien. Lo que se rechaza no deja nada a medias.</summary>
    private Task<IResult> SaveAsync(Func<CancellationToken, Task<IResult>> change, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                // Si la base pidió repetir, se parte de cero.
                db.ChangeTracker.Clear();
                var result = await change(token);
                if (result is not IStatusCodeHttpResult { StatusCode: >= 400 })
                {
                    await db.SaveChangesAsync(token);
                }

                return result;
            },
            cancellationToken);

    private async Task<T?> FindOrAddAsync<T>(Guid? id, Func<Task<T>> create, CancellationToken cancellationToken)
        where T : BusinessEntity =>
        id is { } known
            ? await db.Set<T>().SingleOrDefaultAsync(entity => entity.Id == known, cancellationToken)
            : db.Add(await create()).Entity;

    private Task<bool> IsReadyAsync(Guid photoId, CancellationToken cancellationToken) =>
        db.Set<Photo>().AnyAsync(photo => photo.Id == photoId && photo.Status == PhotoStatus.Ready, cancellationToken);

    private async Task<int> NextPositionAsync(Guid categoryId, CancellationToken cancellationToken) =>
        await db.Set<Product>().Where(product => product.CategoryId == categoryId).MaxAsync(product => (int?)product.SortOrder, cancellationToken) + 1 ?? 0;

    /// <param name="copies">Cada opción nueva con la opción de la que salió. Una que no sea de este negocio no trae nada.</param>
    private async Task CopyRecipesAsync(Dictionary<Guid, Guid> copies, CancellationToken cancellationToken)
    {
        var originals = copies.Values.ToList();
        var lines = (await db.Set<RecipeLine>().AsNoTracking()
            .Where(line => line.OptionItemId != null && originals.Contains(line.OptionItemId.Value))
            .ToListAsync(cancellationToken)).ToLookup(line => line.OptionItemId!.Value);
        db.AddRange(copies.SelectMany(copy => lines[copy.Value].Select(
            line => new RecipeLine { OptionItemId = copy.Key, SupplyId = line.SupplyId, Quantity = line.Quantity })));
    }

    private async Task LinkGroupsAsync(Guid productId, List<Guid> groupIds, CancellationToken cancellationToken)
    {
        var links = await db.Set<ProductOptionGroup>().Where(link => link.ProductId == productId).ToListAsync(cancellationToken);
        db.RemoveRange(links.Where(link => !groupIds.Contains(link.OptionGroupId)));
        foreach (var (groupId, position) in groupIds.Select((id, index) => (id, index)))
        {
            var link = links.Find(existing => existing.OptionGroupId == groupId)
                ?? db.Add(new ProductOptionGroup { ProductId = productId, OptionGroupId = groupId }).Entity;
            link.SortOrder = position;
        }
    }
}
