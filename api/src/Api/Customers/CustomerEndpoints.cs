using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Schedules;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Push;

namespace SnackPedidos.Api.Customers;

/// <summary>
/// La página del cliente. No hay sesión: el permiso es el enlace del QR, que solo abre un pedido de una tienda.
/// </summary>
public static class CustomerEndpoints
{
    public const string BasePath = "/api/public";
    public const string CorsPolicy = "cliente";

    /// <summary>Colores de la marca: fondo claro y agua en la barra del teléfono.</summary>
    private const string Background = "#F4FAFA";
    private const string Theme = "#85CED1";

    private static readonly JsonSerializerOptions ManifestJson = new() { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower };

    public static void MapCustomers(this IEndpointRouteBuilder routes)
    {
        var store = routes.MapGroup($"{BasePath}/{{business}}").AllowAnonymous().RequireCors(CorsPolicy).AddEndpointFilter<OpenLink>();
        store.MapGet("/orders/{token}", ReadAsync).RequireRateLimiting(RateLimits.CustomerRead);
        store.MapPost("/orders/{token}/requests", AddMoreAsync).RequireRateLimiting(RateLimits.CustomerWrite);
        store.MapPost("/orders/{token}/push", SubscribeAsync).RequireRateLimiting(RateLimits.CustomerWrite);
        store.MapDelete("/orders/{token}/push", UnsubscribeAsync).RequireRateLimiting(RateLimits.CustomerWrite);
        store.MapPost("/orders/{token}/install", InstallAsync).RequireRateLimiting(RateLimits.CustomerWrite);
        store.MapGet("/hours", HoursAsync).RequireRateLimiting(RateLimits.CustomerRead);
        store.MapGet("/manifest", ManifestAsync).RequireRateLimiting(RateLimits.CustomerRead);
        store.MapPost("/visitor", UseInstallCodeAsync).RequireRateLimiting(RateLimits.CustomerWrite);
        store.MapGet("/latest", LatestAsync).RequireRateLimiting(RateLimits.CustomerRead);
        routes.MapHub<OrderHub>(OrderHub.Path).AllowAnonymous().RequireCors(CorsPolicy).RequireRateLimiting(RateLimits.CustomerRead);
    }

    private static async Task<OrderPage> ReadAsync(
        long? menu, VisitorService visitors, OrderPageReader pages, CancellationToken cancellationToken) =>
        await pages.ReadAsync(await visitors.GreetAsync(cancellationToken), menu, cancellationToken);

    private static async Task<IResult> AddMoreAsync(AddMoreRequest request, AddMoreService service, CancellationToken cancellationToken) =>
        request.RequestId == Guid.Empty
            ? Problems.Invalid("Revisa los datos")
            : await service.AddAsync(request, cancellationToken) is { } rejection
                ? Problems.Conflict(rejection.Code, rejection.Reason)
                : Results.NoContent();

    private static async Task<IResult> SubscribeAsync(SubscribeRequest request, VisitorService visitors, CancellationToken cancellationToken)
    {
        if (!PushServices.IsKnown(request.Endpoint, out _) || !PushEncryption.AreKeysValid(request.Keys.P256dh, request.Keys.Auth))
        {
            return Problems.Invalid("Tu navegador no recibe avisos. Deja abierta esta página", "browser_not_supported");
        }

        return await visitors.SubscribeAsync(request, cancellationToken) ? Results.NoContent() : TooManyFollowers();
    }

    private static async Task<IResult> UnsubscribeAsync(VisitorService visitors, CancellationToken cancellationToken)
    {
        await visitors.ForgetAsync(cancellationToken);
        return Results.NoContent();
    }

    private static async Task<IResult> InstallAsync(VisitorService visitors, CancellationToken cancellationToken) =>
        await visitors.CreateInstallCodeAsync(cancellationToken) is { } code ? Results.Ok(new InstallCode(code)) : TooManyFollowers();

    private static async Task<IResult> UseInstallCodeAsync(UseInstallCode request, VisitorService visitors, CancellationToken cancellationToken) =>
        await visitors.UseInstallCodeAsync(request.Code, cancellationToken)
            ? Results.NoContent()
            : Problems.NotFound("Ese enlace ya se usó");

    private static async Task<IResult> LatestAsync(VisitorService visitors, CancellationToken cancellationToken) =>
        await visitors.FindLatestOrderAsync(cancellationToken) is { } token
            ? Results.Ok(new LatestOrder(token))
            : Problems.NotFound("No encontramos tu pedido");

    /// <summary>Sin contenido si la tienda no ha puesto su horario.</summary>
    private static async Task<IResult> HoursAsync(OpeningHoursService hours, CancellationToken cancellationToken) =>
        await hours.ReadForCustomersAsync(cancellationToken) is { } view ? Results.Ok(view) : Results.NoContent();

    /// <summary>
    /// Cada tienda se guarda en la pantalla de inicio como algo aparte, con su nombre. El icono abre el pedido más
    /// reciente y, en iPhone, lleva el código que lo une con Safari.
    /// </summary>
    private static async Task<IResult> ManifestAsync(
        string? order, string? code, CustomerAccess access, AppDbContext db, CustomerPages pages, CancellationToken cancellationToken)
    {
        var name = await db.InTransactionAsync(token => db.Set<Business>().Select(business => business.Name).SingleAsync(token), cancellationToken);
        var home = $"{pages.BaseUrl}/{access.Slug}/";
        var query = new QueryString();
        if (PublicToken.IsValid(order))
        {
            query = query.Add("pedido", order);
        }

        if (code is { Length: > 0 and < 100 })
        {
            query = query.Add("enlace", code);
        }

        var manifest = new StoreManifest(
            name,
            name,
            home,
            home + query.ToUriComponent(),
            home,
            "standalone",
            Background,
            Theme,
            "es-MX",
            [
                new($"{pages.BaseUrl}/icono-192.png", "192x192", "image/png"),
                new($"{pages.BaseUrl}/icono-512.png", "512x512", "image/png"),
                new($"{pages.BaseUrl}/icono-recortable-512.png", "512x512", "image/png", "maskable"),
            ]);
        return Results.Json(manifest, ManifestJson, "application/manifest+json");
    }

    private static IResult TooManyFollowers() =>
        Problems.Conflict("too_many_followers", "Este pedido ya avisa a varios celulares");
}

/// <param name="BaseUrl">Dirección pública de la página del cliente.</param>
public sealed record CustomerPages(string BaseUrl);
