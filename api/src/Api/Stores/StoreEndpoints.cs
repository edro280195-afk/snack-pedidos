using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Customers;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Common;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Photos;

namespace SnackPedidos.Api.Stores;

/// <summary>Las tiendas que ve cualquiera en Antojo Listo, y donde cada dueño decide si aparece.</summary>
public static class StoreEndpoints
{
    private static readonly string TooLong = $"Busca con hasta {SearchText.MaxLength} letras";

    public static void MapStores(this IEndpointRouteBuilder routes)
    {
        var explore = routes.MapGroup(CustomerEndpoints.BasePath)
            .AllowAnonymous()
            .RequireCors(CustomerEndpoints.CorsPolicy)
            .RequireRateLimiting(RateLimits.CustomerRead);
        explore.MapGet("/stores", FindAsync);
        explore.MapGet("/stores/map", FindInMapAsync);
        explore.MapGet("/{business}/store", ReadPageAsync).AddEndpointFilter<OpenLink>();

        var mine = routes.MapGroup("/api/admin/storefront").RequirePermission(Permission.ManageBusiness);
        mine.MapGet("/", ReadMineAsync);
        mine.MapPut("/", SaveMineAsync);
        mine.MapGet("/blocked", ReadBlockedAsync);
        mine.MapDelete("/blocked/{id:guid}", UnblockAsync);
    }

    private static async Task<IResult> FindAsync(
        [AsParameters] StoreZone zone, string? text, string? craving, int? skip, StoreDirectory stores, CancellationToken cancellationToken) =>
        !zone.IsValid ? Problems.Invalid("Falta decir dónde buscar")
        : text is { Length: > SearchText.MaxLength } ? Problems.Invalid(TooLong)
        : Results.Ok(await stores.FindAsync(zone, text, craving, Math.Max(0, skip ?? 0), cancellationToken));

    private static async Task<IResult> FindInMapAsync(
        [AsParameters] StoreZone zone, string? text, string? craving, StoreDirectory stores, CancellationToken cancellationToken) =>
        !zone.IsValid ? Problems.Invalid("Falta decir dónde buscar")
        : text is { Length: > SearchText.MaxLength } ? Problems.Invalid(TooLong)
        : Results.Ok(await stores.FindPinsAsync(zone, text, craving, cancellationToken));

    private static async Task<IResult> ReadPageAsync(CustomerAccess access, StoreDirectory stores, CancellationToken cancellationToken) =>
        await stores.ReadPageAsync(access.BusinessId, cancellationToken) is { } page
            ? Results.Ok(page)
            : Problems.NotFound("Esta tienda no aparece en Antojo Listo");

    private static Task<StorefrontView> ReadMineAsync(
        AppDbContext db, PhotoStorage photos, PlanTerms terms, TimeProvider clock, CancellationToken cancellationToken) =>
        db.InTransactionAsync(token => ShowAsync(db, photos, terms, clock, token), cancellationToken);

    private static async Task<IResult> SaveMineAsync(
        StorefrontData request, CurrentAccess access, AppDbContext db, StoreDirectory stores, PhotoStorage photos, PlanTerms terms,
        TimeProvider clock, CancellationToken cancellationToken)
    {
        if (request is not { Latitude: { } latitude, Longitude: { } longitude })
        {
            return Problems.Invalid("Falta poner dónde está tu negocio");
        }

        var phone = string.IsNullOrWhiteSpace(request.Phone) ? null : string.Concat(request.Phone.Where(char.IsAsciiDigit));
        if (StorefrontRules.FindProblem(request.Address, request.State, request.City, latitude, longitude, phone) is { } problem)
        {
            return Problems.Invalid(problem);
        }

        var saved = await db.InTransactionAsync(
            async token =>
            {
                if (request.CoverId is { } coverId && !await IsCoverAsync(db, coverId, token))
                {
                    return null;
                }

                var front = await db.Set<Storefront>().SingleOrDefaultAsync(token);
                if (front is null)
                {
                    front = new Storefront { Address = string.Empty, State = string.Empty, City = string.Empty };
                    db.Add(front);
                }

                front.Listed = request.Listed;
                front.TakesOrders = request.TakesOrders;
                front.Address = request.Address.Trim();
                front.State = request.State;
                front.City = request.City.Trim();
                front.Latitude = Math.Round(latitude, 6);
                front.Longitude = Math.Round(longitude, 6);
                front.Phone = phone;
                front.CoverId = request.CoverId;
                front.UpdatedAt = clock.GetUtcNow();
                await db.SaveChangesAsync(token);
                return await ShowAsync(db, photos, terms, clock, token);
            },
            cancellationToken);
        if (saved is null)
        {
            return Problems.Invalid("Esa foto no sirve de portada. Sube una acostada.");
        }

        stores.Forget(access.BusinessId);
        return Results.Ok(saved);
    }

    private static Task<List<BlockedCustomer>> ReadBlockedAsync(AppDbContext db, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            token => (
                from block in db.Set<CustomerBlock>()
                join staff in db.Set<StaffMember>() on block.CreatedBy equals staff.Id
                orderby block.CreatedAt descending
                select new BlockedCustomer(block.Id, block.CustomerName, block.CreatedAt, staff.Name))
                .ToListAsync(token),
            cancellationToken);

    private static Task<IResult> UnblockAsync(Guid id, AppDbContext db, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token => await db.Set<CustomerBlock>().Where(block => block.Id == id).ExecuteDeleteAsync(token) == 1
                ? Results.NoContent()
                : Problems.NotFound("No encontramos a ese cliente"),
            cancellationToken);

    private static async Task<bool> IsCoverAsync(AppDbContext db, Guid photoId, CancellationToken cancellationToken) =>
        await db.Set<Photo>().AsNoTracking().SingleOrDefaultAsync(photo => photo.Id == photoId, cancellationToken)
            is { Status: PhotoStatus.Ready, Width: { } width, Height: { } height } && PhotoFiles.IsWide(width, height);

    private static async Task<StorefrontView> ShowAsync(
        AppDbContext db, PhotoStorage photos, PlanTerms terms, TimeProvider clock, CancellationToken cancellationToken)
    {
        var business = await db.Set<Business>().AsNoTracking().SingleAsync(cancellationToken);
        var front = await db.Set<Storefront>().AsNoTracking().SingleOrDefaultAsync(cancellationToken);
        return new StorefrontView(
            front is null
                ? null
                : new StorefrontData(front.Listed, front.Address, front.State, front.City, front.Latitude, front.Longitude, front.Phone, front.CoverId,
                    front.TakesOrders),
            StoreDirectory.VisibilityOf(business, front is { Listed: true }, clock.GetUtcNow(), terms),
            $"/{business.Slug}",
            StorefrontRules.States,
            photos.PublicFolder(business.Id));
    }
}
