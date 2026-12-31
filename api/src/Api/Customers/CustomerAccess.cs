using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Customers;

/// <param name="OrderId">El pedido, o lo que se mandó desde la app mientras la tienda lo contesta: es el mismo.</param>
public sealed record LinkedOrder(Guid BusinessId, Guid OrderId);

/// <summary>
/// Abre el enlace del QR. La tienda y el número al azar se revisan juntos: un número correcto con otra tienda no
/// encuentra nada.
/// </summary>
public sealed class OrderLinks(BusinessDatabase database, IMemoryCache cache, TimeProvider clock)
{
    /// <summary>Después de entregarse, el enlace sirve un rato más y luego deja de responder.</summary>
    public static readonly TimeSpan VisibleAfterClosing = TimeSpan.FromHours(12);

    private static readonly TimeSpan CacheAge = TimeSpan.FromMinutes(10);

    public async Task<Guid?> FindBusinessAsync(string? slug, CancellationToken cancellationToken)
    {
        if (slug is null || SlugRules.FindProblem(slug) is not null)
        {
            return null;
        }

        var key = (typeof(OrderLinks), slug);
        if (cache.TryGetValue(key, out Guid known))
        {
            return known;
        }

        await using var db = database.Open(null);
        var found = await db.InTransactionAsync(
            async token => (await db.Database.SqlQuery<Guid?>($"SELECT find_business({slug}) AS \"Value\"").ToListAsync(token)).Single(),
            cancellationToken);
        if (found is { } businessId)
        {
            cache.Set(key, businessId, CacheAge);
        }

        return found;
    }

    public async Task<LinkedOrder?> FindOrderAsync(string? slug, string? publicToken, CancellationToken cancellationToken)
    {
        if (!PublicToken.IsValid(publicToken) || await FindBusinessAsync(slug, cancellationToken) is not { } businessId)
        {
            return null;
        }

        await using var db = database.Open(businessId);
        var orderId = await db.InTransactionAsync(
            async token =>
            {
                var now = clock.GetUtcNow();
                return await Visible(db, now)
                    .Where(order => order.PublicToken == publicToken)
                    .Select(order => (Guid?)order.Id)
                    .SingleOrDefaultAsync(token)
                    ?? await VisiblePickups(db, now)
                        .Where(pickup => pickup.PublicToken == publicToken)
                        .Select(pickup => (Guid?)pickup.Id)
                        .SingleOrDefaultAsync(token);
            },
            cancellationToken);
        return orderId is { } id ? new LinkedOrder(businessId, id) : null;
    }

    public static IQueryable<CustomerOrder> Visible(AppDbContext db, DateTimeOffset now)
    {
        var oldest = now - VisibleAfterClosing;
        return db.Set<CustomerOrder>().Where(order => (order.DeliveredAt ?? order.CancelledAt) == null || (order.DeliveredAt ?? order.CancelledAt) > oldest);
    }

    /// <summary>Lo que se mandó desde la app y todavía no es un pedido, o ya no lo fue. El enlace es el mismo.</summary>
    public static IQueryable<PickupRequest> VisiblePickups(AppDbContext db, DateTimeOffset now)
    {
        var oldest = now - VisibleAfterClosing;
        return db.Set<PickupRequest>()
            .Where(pickup => pickup.Status != PickupStatus.Accepted && (pickup.ResolvedAt == null || pickup.ResolvedAt > oldest));
    }
}

/// <summary>A qué tienda y a qué pedido pertenece esta petición. Sale del enlace, ya comprobado.</summary>
public sealed class CustomerAccess
{
    private Guid? _orderId;

    public Guid BusinessId { get; private set; }

    public string Slug { get; private set; } = string.Empty;

    public Guid OrderId => _orderId ?? throw new InvalidOperationException("Esta operación necesita un pedido.");

    public void Set(Guid businessId, string slug, Guid? orderId)
    {
        BusinessId = businessId;
        Slug = slug;
        _orderId = orderId;
    }
}

/// <summary>Comprueba el enlace antes de que la ruta haga nada y deja la base apuntando solo a esa tienda.</summary>
public sealed class OpenLink(OrderLinks links) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var slug = http.GetRouteValue("business") as string;
        Guid? businessId;
        Guid? orderId = null;
        if (http.Request.RouteValues.TryGetValue("token", out var token))
        {
            var order = await links.FindOrderAsync(slug, token as string, http.RequestAborted);
            (businessId, orderId) = (order?.BusinessId, order?.OrderId);
        }
        else
        {
            businessId = await links.FindBusinessAsync(slug, http.RequestAborted);
        }

        if (businessId is not { } found)
        {
            return Problems.NotFound("No encontramos este pedido");
        }

        http.RequestServices.GetRequiredService<BusinessContext>().Use(found);
        http.RequestServices.GetRequiredService<CustomerAccess>().Set(found, slug!, orderId);
        return await next(context);
    }
}
