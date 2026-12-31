using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Customers;
using SnackPedidos.Api.Stores;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Common;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Places;

/// <summary>
/// Buscar una dirección: el negocio, para ponerse en el mapa y poner las tiendas donde se surte; el cliente, para ver
/// qué hay cerca sin dar su ubicación.
/// </summary>
public static class PlaceEndpoints
{
    private const int MinLength = 3;

    public static void MapPlaces(this IEndpointRouteBuilder routes)
    {
        var places = routes.MapGroup("/api/admin/places")
            .RequirePermission(Permission.ManageOperation)
            .RequireRateLimiting(RateLimits.Places);
        places.MapGet("/", SearchAsync);
        places.MapGet("/at", DescribeAsync);

        // Lo que escribe un cliente puede ser su casa: va en el cuerpo, porque las direcciones web quedan anotadas en el camino.
        routes.MapPost($"{CustomerEndpoints.BasePath}/places", SearchForCustomerAsync)
            .AllowAnonymous()
            .RequireCors(CustomerEndpoints.CorsPolicy)
            .RequireRateLimiting(RateLimits.CustomerPlaces);
    }

    private static Task<IResult> SearchForCustomerAsync(CustomerSearch search, PlaceFinder finder, CancellationToken cancellationToken) =>
        FindAsync(
            search.Text,
            _ => Task.FromResult<(double, double)?>(
                new StoreZone(search.Latitude, search.Longitude).IsValid ? (search.Latitude!.Value, search.Longitude!.Value) : null),
            finder,
            "El buscador no contestó. Intenta de nuevo",
            cancellationToken);

    /// <summary>Si el negocio ya está en el mapa, salen primero los lugares de su ciudad.</summary>
    private static Task<IResult> SearchAsync(string? text, AppDbContext db, PlaceFinder finder, CancellationToken cancellationToken) =>
        FindAsync(
            text,
            async token => await db.InTransactionAsync(
                inner => db.Set<Storefront>().AsNoTracking().SingleOrDefaultAsync(inner), token) is { } front
                    ? ((double)front.Latitude, (double)front.Longitude)
                    : null,
            finder,
            "El buscador no contestó. Acerca el mapa hasta tu calle",
            cancellationToken);

    /// <param name="findNear">Desde dónde se busca, para que salga primero lo de esa ciudad.</param>
    private static async Task<IResult> FindAsync(
        string? text,
        Func<CancellationToken, Task<(double Latitude, double Longitude)?>> findNear,
        PlaceFinder finder,
        string silent,
        CancellationToken cancellationToken)
    {
        if (text?.Trim() is not { Length: >= MinLength and <= SearchText.MaxLength } wanted)
        {
            return Problems.Invalid($"Escribe de {MinLength} a {SearchText.MaxLength} letras");
        }

        return await finder.SearchAsync(wanted, await findNear(cancellationToken), cancellationToken) is { } found
            ? Results.Ok(found)
            : Problems.Unavailable(silent);
    }

    private static async Task<IResult> DescribeAsync(
        decimal latitude, decimal longitude, PlaceFinder finder, CancellationToken cancellationToken) =>
        !MapPoints.IsInMexico(latitude, longitude)
            ? Problems.Invalid("Ese punto no está en México")
            : await finder.DescribeAsync(latitude, longitude, cancellationToken) is { } place
                ? Results.Ok(place)
                : Results.NoContent();
}
