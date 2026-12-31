using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Sync;

/// <summary>El menú en uso, con sus opciones. Debe leerse dentro de una transacción.</summary>
public static class CatalogReader
{
    /// <summary>Lo que se le puede enseñar a un cliente: sin lo agotado ni las categorías que quedan vacías.</summary>
    public static CatalogView OnlyAvailable(CatalogView menu)
    {
        var products = menu.Products.Where(product => product.Available).ToList();
        var categories = products.Select(product => product.CategoryId).ToHashSet();
        return menu with { Products = products, Categories = [.. menu.Categories.Where(category => categories.Contains(category.Id))] };
    }

    public static async Task<CatalogView> ReadAsync(AppDbContext db, CancellationToken cancellationToken)
    {
        var categories = await db.Set<Category>()
            .Where(category => category.Active)
            .OrderBy(category => category.SortOrder).ThenBy(category => category.Name)
            .Select(category => new CategoryView(category.Id, category.Name, category.ArtKey))
            .ToListAsync(cancellationToken);
        var products = await (
            from product in db.Set<Product>().AsNoTracking()
            join photo in db.Set<Photo>() on product.PhotoId equals photo.Id into found
            from photo in found.DefaultIfEmpty()
            where product.Active
            orderby product.SortOrder, product.Name
            select new { Product = product, Color = photo == null ? null : photo.DominantColor }).ToListAsync(cancellationToken);
        var groups = await db.Set<OptionGroup>().AsNoTracking()
            .Where(group => group.Active)
            .OrderBy(group => group.Name)
            .ToListAsync(cancellationToken);
        var options = (await db.Set<OptionItem>().AsNoTracking()
            .Where(option => option.Active)
            .OrderBy(option => option.SortOrder).ThenBy(option => option.Name)
            .ToListAsync(cancellationToken)).ToLookup(option => option.OptionGroupId);
        var activeGroups = groups.Select(group => group.Id).ToHashSet();
        var links = (await db.Set<ProductOptionGroup>().AsNoTracking()
            .OrderBy(link => link.SortOrder)
            .ToListAsync(cancellationToken)).Where(link => activeGroups.Contains(link.OptionGroupId)).ToLookup(link => link.ProductId);

        return new CatalogView(
            categories,
            [
                .. products.Select(row => new ProductView(
                    row.Product.Id,
                    row.Product.CategoryId,
                    row.Product.Name,
                    row.Product.BasePrice,
                    row.Product.PhotoId,
                    row.Color,
                    row.Product.Available,
                    [.. links[row.Product.Id].Select(link => link.OptionGroupId)])),
            ],
            [
                .. groups.Select(group => new OptionGroupView(
                    group.Id,
                    group.Name,
                    group.Kind,
                    group.MinSelect,
                    group.MaxSelect,
                    [.. options[group.Id].Select(option => new OptionView(option.Id, option.Name, option.PriceDelta, option.IsDefault))])),
            ]);
    }
}
