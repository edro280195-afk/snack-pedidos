using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Push;

namespace SnackPedidos.Api.Customers;

/// <summary>
/// Clientes que pidieron avisos. Quien solo mira su pedido no deja rastro: el visitante nace cuando toca "Avísame".
/// </summary>
public sealed class VisitorService(
    AppDbContext db, CustomerAccess access, CredentialService credentials, SecretBox secrets, IHttpContextAccessor accessor, TimeProvider clock)
{
    private const int MaxFollowers = 10;
    private const int MaxSubscriptions = 5;
    private static readonly TimeSpan CodeLifetime = TimeSpan.FromHours(1);
    private static readonly TimeSpan SeenInterval = TimeSpan.FromDays(1);

    private HttpContext Http => accessor.HttpContext ?? throw new InvalidOperationException("Solo se usa dentro de una petición.");

    /// <summary>Quien ya activó los avisos en esta tienda no tiene que volver a pedirlos en su siguiente pedido.</summary>
    /// <returns>Si a este cliente le va a llegar el aviso de este pedido.</returns>
    public async Task<bool> GreetAsync(CancellationToken cancellationToken)
    {
        if (ReadHash() is not { } hash)
        {
            return false;
        }

        var (known, follows) = await db.InTransactionAsync(
            async token =>
            {
                if (await FindAsync(hash, token) is not { } visitor)
                {
                    return (false, false);
                }

                await TouchAsync(visitor, token);
                var hasNotices = await Subscriptions(visitor.Id).AnyAsync(token);
                return (true, hasNotices && await FollowAsync(visitor.Id, onlyIfOpen: true, token));
            },
            cancellationToken);
        if (known)
        {
            // Cada visita vuelve a contar los 90 días.
            VisitorCookie.Set(Http.Response, access.Slug, VisitorCookie.Read(Http.Request)!);
        }

        return follows;
    }

    /// <returns>Falso si este pedido ya tiene demasiados celulares pendientes de él.</returns>
    public Task<bool> SubscribeAsync(SubscribeRequest request, CancellationToken cancellationToken) =>
        WithVisitorAsync(
            async (visitor, _, token) =>
            {
                var now = clock.GetUtcNow();
                var known = await db.Set<PushSubscription>().SingleOrDefaultAsync(entity => entity.Endpoint == request.Endpoint, token);
                if (known is null)
                {
                    known = new PushSubscription
                    {
                        Endpoint = request.Endpoint,
                        P256dh = request.Keys.P256dh,
                        Auth = request.Keys.Auth,
                        CreatedAt = now,
                    };
                    db.Add(known);
                }

                // La dirección solo la conoce ese navegador: si borró sus cookies, sigue siendo suya.
                known.VisitorId = visitor.Id;
                known.P256dh = request.Keys.P256dh;
                known.Auth = request.Keys.Auth;
                known.DisabledAt = null;
                await db.SaveChangesAsync(token);

                var extra = await Subscriptions(visitor.Id)
                    .OrderByDescending(entity => entity.Id == known.Id).ThenByDescending(entity => entity.CreatedAt)
                    .Skip(MaxSubscriptions)
                    .Select(entity => entity.Id)
                    .ToListAsync(token);
                await DisableAsync(db.Set<PushSubscription>().Where(entity => extra.Contains(entity.Id)), now, token);
                return await FollowAsync(visitor.Id, onlyIfOpen: false, token);
            },
            cancellationToken);

    /// <summary>
    /// "Ya no avisarme" vale para toda la tienda y borra todo lo que ella sabía de este celular, como promete el aviso
    /// de privacidad.
    /// </summary>
    public async Task ForgetAsync(CancellationToken cancellationToken)
    {
        if (ReadHash() is not { } hash)
        {
            return;
        }

        await db.InTransactionAsync(
            async token =>
            {
                if (await FindAsync(hash, token) is not { } visitor)
                {
                    return 0;
                }

                var subscriptions = db.Set<PushSubscription>().Where(entity => entity.VisitorId == visitor.Id);
                await db.Set<PickupRequest>().Where(entity => entity.VisitorId == visitor.Id)
                    .ExecuteUpdateAsync(set => set.SetProperty(entity => entity.VisitorId, (Guid?)null), token);

                // El bloqueo se queda, ya sin su celular: borrar los datos no puede ser la forma de quitárselo.
                await db.Set<CustomerBlock>().Where(entity => entity.VisitorId == visitor.Id)
                    .ExecuteUpdateAsync(set => set.SetProperty(entity => entity.VisitorId, (Guid?)null), token);
                await db.Set<Notice>().Where(notice => subscriptions.Any(entity => entity.Id == notice.PushSubscriptionId)).ExecuteDeleteAsync(token);
                await subscriptions.ExecuteDeleteAsync(token);
                await db.Set<VisitorLink>().Where(entity => entity.VisitorId == visitor.Id).ExecuteDeleteAsync(token);
                await db.Set<OrderFollower>().Where(entity => entity.VisitorId == visitor.Id).ExecuteDeleteAsync(token);
                return await db.Set<Visitor>().Where(entity => entity.Id == visitor.Id).ExecuteDeleteAsync(token);
            },
            cancellationToken);
        VisitorCookie.Delete(Http.Response, access.Slug);
    }

    /// <summary>
    /// En iPhone la página guardada en inicio no comparte cookies con Safari. Este código, que viaja en el icono nuevo,
    /// le lleva la misma identidad una sola vez.
    /// </summary>
    /// <returns>Nulo si este pedido ya tiene demasiados celulares pendientes de él.</returns>
    public Task<string?> CreateInstallCodeAsync(CancellationToken cancellationToken) =>
        WithVisitorAsync(
            async (visitor, visitorToken, token) =>
            {
                if (!await FollowAsync(visitor.Id, onlyIfOpen: false, token))
                {
                    return null;
                }

                await db.Set<VisitorLink>().Where(link => link.VisitorId == visitor.Id && link.UsedAt == null).ExecuteDeleteAsync(token);
                var (secret, _) = credentials.NewSecret();
                db.Add(new VisitorLink
                {
                    VisitorId = visitor.Id,
                    CodeHash = secret.Hash,
                    SealedToken = secrets.Seal(access.BusinessId, visitorToken),
                    ExpiresAt = clock.GetUtcNow() + CodeLifetime,
                });
                await db.SaveChangesAsync(token);
                return secret.Token;
            },
            cancellationToken);

    public async Task<bool> UseInstallCodeAsync(string code, CancellationToken cancellationToken)
    {
        if (credentials.FingerprintOf(code) is not { } hash)
        {
            return false;
        }

        var sealedToken = await db.InTransactionAsync(
            async token =>
            {
                var now = clock.GetUtcNow();
                var link = db.Set<VisitorLink>().Where(entity => entity.CodeHash == hash && entity.UsedAt == null && entity.ExpiresAt > now);
                var found = await link.Select(entity => entity.SealedToken).SingleOrDefaultAsync(token);

                // Si dos páginas lo usan a la vez, solo una lo consigue.
                var used = await link.ExecuteUpdateAsync(
                    set => set.SetProperty(entity => entity.UsedAt, now).SetProperty(entity => entity.SealedToken, (string?)null), token);
                return used == 1 ? found : null;
            },
            cancellationToken);
        if (sealedToken is null)
        {
            return false;
        }

        VisitorCookie.Set(Http.Response, access.Slug, secrets.Open(access.BusinessId, sealedToken));
        return true;
    }

    /// <summary>El último pedido de este cliente que todavía se puede ver. Es lo que abre el icono guardado en inicio.</summary>
    public async Task<string?> FindLatestOrderAsync(CancellationToken cancellationToken) =>
        ReadHash() is not { } hash
            ? null
            : await db.InTransactionAsync(
                async token =>
                {
                    if (await FindAsync(hash, token) is not { } visitor)
                    {
                        return null;
                    }

                    var now = clock.GetUtcNow();
                    var orders = OrderLinks.Visible(db, now)
                        .Where(order => db.Set<OrderFollower>().Any(follower => follower.OrderId == order.Id && follower.VisitorId == visitor.Id))
                        .Select(order => new { order.CreatedAt, order.PublicToken });
                    var pickups = OrderLinks.VisiblePickups(db, now)
                        .Where(pickup => pickup.VisitorId == visitor.Id)
                        .Select(pickup => new { pickup.CreatedAt, pickup.PublicToken });
                    return await orders.Concat(pickups)
                        .OrderByDescending(found => found.CreatedAt)
                        .Select(found => found.PublicToken)
                        .FirstOrDefaultAsync(token);
                },
                cancellationToken);

    /// <summary>Trabaja con el visitante de la cookie, o con uno nuevo si todavía no hay.</summary>
    public async Task<T> WithVisitorAsync<T>(Func<Visitor, string, CancellationToken, Task<T>> work, CancellationToken cancellationToken)
    {
        var hash = ReadHash();
        var (visitorToken, result) = await db.InTransactionAsync(
            async token =>
            {
                if (hash is not null && await FindAsync(hash, token) is { } known)
                {
                    await TouchAsync(known, token);
                    var current = VisitorCookie.Read(Http.Request)!;
                    return (current, await work(known, current, token));
                }

                var (secret, _) = credentials.NewSecret();
                var visitor = new Visitor { TokenHash = secret.Hash, LastSeenAt = clock.GetUtcNow() };
                db.Add(visitor);
                await db.SaveChangesAsync(token);
                return (secret.Token, await work(visitor, secret.Token, token));
            },
            cancellationToken);
        VisitorCookie.Set(Http.Response, access.Slug, visitorToken);
        return result;
    }

    private async Task<bool> FollowAsync(Guid visitorId, bool onlyIfOpen, CancellationToken cancellationToken)
    {
        var orderId = access.OrderId;

        // Lo que se mandó desde la app todavía no es un pedido: la respuesta le llega a quien lo mandó.
        if (await db.Set<PickupRequest>().Where(pickup => pickup.Id == orderId && pickup.Status != PickupStatus.Accepted)
            .Select(pickup => new { pickup.VisitorId }).SingleOrDefaultAsync(cancellationToken) is { } request)
        {
            return request.VisitorId == visitorId;
        }

        var followers = db.Set<OrderFollower>().Where(follower => follower.OrderId == orderId);
        if (await followers.AnyAsync(follower => follower.VisitorId == visitorId, cancellationToken))
        {
            return true;
        }

        if ((onlyIfOpen && !await db.Set<CustomerOrder>().AnyAsync(order => order.Id == orderId && order.Status == OrderStatus.Open, cancellationToken))
            || await followers.CountAsync(cancellationToken) >= MaxFollowers)
        {
            return false;
        }

        // Dos pestañas a la vez pueden llegar aquí juntas.
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO order_follower (id, business_id, order_id, visitor_id)
            VALUES ({Guid.CreateVersion7()}, {access.BusinessId}, {orderId}, {visitorId})
            ON CONFLICT DO NOTHING
            """,
            cancellationToken);
        return true;
    }

    private IQueryable<PushSubscription> Subscriptions(Guid visitorId) =>
        db.Set<PushSubscription>().Where(entity => entity.VisitorId == visitorId && entity.DisabledAt == null);

    private static Task<int> DisableAsync(IQueryable<PushSubscription> subscriptions, DateTimeOffset now, CancellationToken cancellationToken) =>
        subscriptions.ExecuteUpdateAsync(set => set.SetProperty(entity => entity.DisabledAt, now), cancellationToken);

    private Task<Visitor?> FindAsync(string hash, CancellationToken cancellationToken) =>
        db.Set<Visitor>().AsNoTracking().SingleOrDefaultAsync(visitor => visitor.TokenHash == hash, cancellationToken);

    private async Task TouchAsync(Visitor visitor, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        if (now - visitor.LastSeenAt >= SeenInterval)
        {
            await db.Set<Visitor>().Where(entity => entity.Id == visitor.Id)
                .ExecuteUpdateAsync(set => set.SetProperty(entity => entity.LastSeenAt, now), cancellationToken);
        }
    }

    private string? ReadHash() => credentials.FingerprintOf(VisitorCookie.Read(Http.Request));
}
