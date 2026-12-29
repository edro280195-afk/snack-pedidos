using System.Buffers.Text;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Push;

namespace SnackPedidos.Api.Customers;

/// <summary>
/// Envía "¡Antojo listo!". Espera en memoria en lugar de preguntarle a la base cada tanto, para dejarla descansar cuando
/// no hay ventas; al arrancar retoma lo que quedó pendiente. Cada aviso se aparta antes de enviarlo, así que ni dos
/// servidores a la vez lo mandan dos veces.
/// </summary>
public sealed class NoticeSender(
    BusinessDatabase database, SecretBox secrets, PushClient push, DeviceNotifier notifier, TimeProvider clock,
    IHostApplicationLifetime lifetime, ILogger<NoticeSender> logger)
    : IHostedService
{
    /// <summary>Si el servidor se apaga a medio envío, otro lo retoma después de esto.</summary>
    private static readonly TimeSpan Lease = TimeSpan.FromSeconds(30);

    /// <summary>Los temporizadores cuentan milisegundos enteros: lo que falte de uno se redondea hacia arriba.</summary>
    private static readonly TimeSpan TimerStep = TimeSpan.FromMilliseconds(1);

    private const string Expired = "expired";

    /// <summary>Un aviso apartado, con todo lo necesario para enviarlo sin volver a leer.</summary>
    private sealed record Outgoing(
        Guid NoticeId, Guid OrderId, Guid SubscriptionId, int Attempt, PushTarget Target, VapidKeys Keys, PushMessage Message, TimeSpan Lifetime);

    public Task StartAsync(CancellationToken cancellationToken)
    {
        _ = ResumeAsync(lifetime.ApplicationStopping);
        return Task.CompletedTask;
    }

    /// <summary>Lo pendiente se queda en la base y se retoma al arrancar.</summary>
    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    /// <summary>Se llama después de guardar.</summary>
    public void Schedule(Guid businessId, DateTimeOffset due) => _ = SendLaterAsync(businessId, due, lifetime.ApplicationStopping);

    /// <summary>Envía lo que ya toca en un negocio.</summary>
    public async Task SendDueAsync(Guid businessId, CancellationToken cancellationToken)
    {
        var (outgoing, expired) = await ClaimAsync(businessId, cancellationToken);
        await Task.WhenAll(outgoing.Select(async notice =>
        {
            var result = await push.SendAsync(notice.Target, notice.Keys, notice.Message, notice.Lifetime, cancellationToken);
            await FinishAsync(businessId, notice, result, cancellationToken);
        }));
        foreach (var (noticeId, orderId) in expired)
        {
            await FailAsync(businessId, noticeId, orderId, Expired, cancellationToken);
        }
    }

    private async Task ResumeAsync(CancellationToken cancellationToken)
    {
        try
        {
            await using var db = database.Open(null);
            var pending = await db.InTransactionAsync(
                token => db.Database.SqlQuery<PendingNotice>($"SELECT business_id, send_after FROM queued_notices()").ToListAsync(token),
                cancellationToken);
            foreach (var notice in pending)
            {
                Schedule(notice.BusinessId, notice.SendAfter);
            }
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogError(exception, "No se pudieron retomar los avisos pendientes");
        }
    }

    private async Task SendLaterAsync(Guid businessId, DateTimeOffset due, CancellationToken cancellationToken)
    {
        try
        {
            // El temporizador puede despertar unos milisegundos antes: si aún no toca, se espera lo que falta. Sin esto el
            // aviso se quedaba guardado y nadie volvía a intentarlo.
            for (var wait = due - clock.GetUtcNow(); wait > TimeSpan.Zero; wait = due - clock.GetUtcNow())
            {
                await Task.Delay(wait + TimerStep, clock, cancellationToken);
            }

            await SendDueAsync(businessId, cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogError(exception, "Falló un envío de avisos");
        }
        catch (OperationCanceledException)
        {
            // El servidor se está apagando: el aviso sigue en la base.
        }
    }

    private async Task<(List<Outgoing> Outgoing, List<(Guid NoticeId, Guid OrderId)> Expired)> ClaimAsync(
        Guid businessId, CancellationToken cancellationToken)
    {
        await using var db = database.Open(businessId);
        return await db.InTransactionAsync(
            async token =>
            {
                var now = clock.GetUtcNow();
                var due = await db.Set<Notice>()
                    .FromSql($"SELECT * FROM notice WHERE status = 'queued' AND send_after <= {now} FOR UPDATE SKIP LOCKED")
                    .ToListAsync(token);
                var outgoing = new List<Outgoing>();
                var expired = new List<(Guid, Guid)>();
                if (due.Count == 0)
                {
                    return (outgoing, expired);
                }

                var business = await db.Set<Business>().AsNoTracking().SingleAsync(token);
                var keys = new VapidKeys(business.VapidPublicKey, secrets.Open(business.Id, business.VapidPrivateKeyEncrypted));
                foreach (var notice in due)
                {
                    // El destinatario se busca otra vez por negocio, pedido y seguidor: nada se da por hecho.
                    var found = await (
                        from order in db.Set<CustomerOrder>()
                        from subscription in db.Set<PushSubscription>()
                        where order.Id == notice.OrderId && subscription.Id == notice.PushSubscriptionId
                            && order.Status == OrderStatus.Ready && subscription.DisabledAt == null
                            && db.Set<OrderFollower>().Any(follower => follower.OrderId == order.Id && follower.VisitorId == subscription.VisitorId)
                        select new { Order = order, Subscription = subscription }).AsNoTracking().SingleOrDefaultAsync(token);
                    if (found is null)
                    {
                        notice.Status = NoticeStatus.Cancelled;
                        continue;
                    }

                    var left = NoticeRules.Lifetime - (now - (found.Order.ReadyAt ?? now));
                    if (left <= TimeSpan.Zero)
                    {
                        expired.Add((notice.Id, notice.OrderId));
                        continue;
                    }

                    notice.Attempts++;
                    notice.SendAfter = now + Lease;
                    outgoing.Add(new Outgoing(
                        notice.Id,
                        notice.OrderId,
                        notice.PushSubscriptionId,
                        notice.Attempts,
                        new PushTarget(found.Subscription.Endpoint, found.Subscription.P256dh, found.Subscription.Auth),
                        keys,
                        Write(business, found.Order),
                        left));
                }

                await db.SaveChangesAsync(token);
                return (outgoing, expired);
            },
            cancellationToken);
    }

    /// <summary>Solo el nombre de la tienda, el número y el enlace. Nunca productos, dinero ni el nombre del cliente.</summary>
    private static PushMessage Write(Business business, CustomerOrder order) => new(
        "¡Antojo listo!",
        $"Tu pedido {order.FolioLetter}{order.Folio.ToString(CultureInfo.InvariantCulture)} te espera en {business.Name}.",
        $"/{business.Slug}/p/{order.PublicToken}",
        Base64Url.EncodeToString(order.Id.ToByteArray()));

    private async Task FinishAsync(Guid businessId, Outgoing notice, PushResult result, CancellationToken cancellationToken)
    {
        switch (result.Outcome)
        {
            case PushOutcome.Sent:
                await RecordSentAsync(businessId, notice, cancellationToken);
                return;
            case PushOutcome.TryAgain when notice.Attempt < NoticeRules.MaxAttempts:
                await RetryAsync(businessId, notice, result.Detail, cancellationToken);
                return;
            default:
                logger.LogWarning("Un aviso no llegó: {Detail}", result.Detail);
                await FailAsync(
                    businessId, notice.NoticeId, notice.OrderId, result.Detail, cancellationToken,
                    goneSubscriptionId: result.Outcome == PushOutcome.Gone ? notice.SubscriptionId : null);
                return;
        }
    }

    private async Task RecordSentAsync(Guid businessId, Outgoing notice, CancellationToken cancellationToken)
    {
        await using var db = database.Open(businessId);
        await db.InTransactionAsync(
            async token =>
            {
                var now = clock.GetUtcNow();
                await db.Set<PushSubscription>().Where(entity => entity.Id == notice.SubscriptionId)
                    .ExecuteUpdateAsync(set => set.SetProperty(entity => entity.LastSuccessAt, now), token);

                // Aunque mientras tanto se haya cancelado: el cliente ya lo recibió.
                return await db.Set<Notice>().Where(entity => entity.Id == notice.NoticeId)
                    .ExecuteUpdateAsync(
                        set => set.SetProperty(entity => entity.Status, NoticeStatus.Sent)
                            .SetProperty(entity => entity.SentAt, now)
                            .SetProperty(entity => entity.LastError, (string?)null),
                        token);
            },
            cancellationToken);
    }

    private async Task RetryAsync(Guid businessId, Outgoing notice, string? detail, CancellationToken cancellationToken)
    {
        var next = clock.GetUtcNow() + NoticeRules.WaitAfter(notice.Attempt);
        await using var db = database.Open(businessId);
        await db.InTransactionAsync(
            token => db.Set<Notice>().Where(entity => entity.Id == notice.NoticeId && entity.Status == NoticeStatus.Queued)
                .ExecuteUpdateAsync(
                    set => set.SetProperty(entity => entity.SendAfter, next).SetProperty(entity => entity.LastError, detail), token),
            cancellationToken);
        Schedule(businessId, next);
    }

    /// <summary>Se rinde con este aviso y se lo dice al mostrador, para que lo llamen por su nombre.</summary>
    private async Task FailAsync(
        Guid businessId, Guid noticeId, Guid orderId, string? detail, CancellationToken cancellationToken, Guid? goneSubscriptionId = null)
    {
        await using var db = database.Open(businessId);
        var revision = await db.InTransactionAsync(
            async token =>
            {
                var business = await BusinessRow.LockAsync(db, businessId, token);
                if (goneSubscriptionId is { } subscriptionId)
                {
                    var now = clock.GetUtcNow();
                    await db.Set<PushSubscription>().Where(entity => entity.Id == subscriptionId)
                        .ExecuteUpdateAsync(set => set.SetProperty(entity => entity.DisabledAt, now), token);
                }

                await db.Set<Notice>().Where(entity => entity.Id == noticeId && entity.Status == NoticeStatus.Queued)
                    .ExecuteUpdateAsync(
                        set => set.SetProperty(entity => entity.Status, NoticeStatus.Failed).SetProperty(entity => entity.LastError, detail), token);
                business.Revision++;
                await db.Set<CustomerOrder>().Where(order => order.Id == orderId)
                    .ExecuteUpdateAsync(set => set.SetProperty(order => order.Revision, business.Revision), token);
                await BusinessRow.SaveRevisionAsync(db, business, token);
                return business.Revision;
            },
            cancellationToken);
        await notifier.ChangedAsync(businessId, revision, [orderId]);
    }

    private sealed record PendingNotice(Guid BusinessId, DateTimeOffset SendAfter);
}
