using System.Buffers.Text;
using System.Globalization;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Devices;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Push;

namespace SnackPedidos.Api.Customers;

/// <summary>
/// Cancela lo que la tienda no contestó a tiempo y le dice a cada cliente qué le respondieron. Espera en memoria, como los
/// avisos de "listo", y al arrancar retoma lo que quedó pendiente.
/// </summary>
public sealed class PickupWatch(
    BusinessDatabase database, SecretBox secrets, PushClient push, DeviceNotifier notifier, OrderPageUpdates pages, CounterCalls calls,
    TimeProvider clock, IHostApplicationLifetime lifetime, ILogger<PickupWatch> logger)
    : IHostedService
{
    private sealed record Answer(Guid SubscriptionId, PushTarget Target, VapidKeys Keys, PushMessage Message);

    private sealed record WaitingPickup(Guid BusinessId, DateTimeOffset ExpiresAt);

    public Task StartAsync(CancellationToken cancellationToken)
    {
        _ = ResumeAsync(lifetime.ApplicationStopping);
        return Task.CompletedTask;
    }

    /// <summary>Lo pendiente se queda en la base y se retoma al arrancar.</summary>
    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    /// <summary>Se llama después de guardar lo que mandó un cliente.</summary>
    public void Schedule(Guid businessId, DateTimeOffset due) => _ = RunAsync(
        async token =>
        {
            await clock.WaitUntilAsync(due, token);
            await ExpireDueAsync(businessId, token);
        });

    /// <summary>Se llama cuando la tienda acaba de contestar. El mostrador no espera a que salga el aviso.</summary>
    public void TellAnswers(Guid businessId) => _ = RunAsync(token => SendAnswersAsync(businessId, token));

    /// <summary>Cancela lo que ya se venció en una tienda.</summary>
    public async Task ExpireDueAsync(Guid businessId, CancellationToken cancellationToken)
    {
        await using var db = database.Open(businessId);
        var (revision, expired) = await db.InTransactionAsync(
            async token =>
            {
                var business = await BusinessRow.LockAsync(db, businessId, token);
                var now = clock.GetUtcNow();
                var due = await db.Set<PickupRequest>()
                    .Where(pickup => pickup.Status == PickupStatus.Pending && pickup.ExpiresAt <= now)
                    .ToListAsync(token);
                if (due.Count == 0)
                {
                    return (business.Revision, (List<Guid>)[]);
                }

                due.ForEach(pickup => pickup.Expire());
                business.Revision++;
                await db.SaveChangesAsync(token);
                await BusinessRow.SaveRevisionAsync(db, business, token);
                return (business.Revision, due.ConvertAll(pickup => pickup.Id));
            },
            cancellationToken);
        if (expired.Count > 0)
        {
            await notifier.ChangedAsync(businessId, revision, []);
            pages.Changed(businessId, expired);
            calls.TellMissed(businessId, expired);
            await SendAnswersAsync(businessId, cancellationToken);
        }
    }

    /// <summary>
    /// Se aparta antes de enviarse: ni dos servidores a la vez lo mandan dos veces. Si el servidor se apaga justo en medio
    /// el aviso se pierde, pero su página lo sigue diciendo.
    /// </summary>
    public async Task SendAnswersAsync(Guid businessId, CancellationToken cancellationToken)
    {
        var answers = await ClaimAsync(businessId, cancellationToken);
        await Task.WhenAll(answers.Select(answer => SendAsync(businessId, answer, cancellationToken)));
    }

    private async Task ResumeAsync(CancellationToken cancellationToken)
    {
        try
        {
            await using var db = database.Open(null);
            var waiting = await db.InTransactionAsync(
                token => db.Database.SqlQuery<WaitingPickup>($"SELECT business_id, expires_at FROM waiting_pickups()").ToListAsync(token),
                cancellationToken);
            foreach (var pickup in waiting)
            {
                Schedule(pickup.BusinessId, pickup.ExpiresAt);
            }
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogError(exception, "No se pudieron retomar los pedidos por contestar");
        }
    }

    private async Task RunAsync(Func<CancellationToken, Task> work)
    {
        try
        {
            await work(lifetime.ApplicationStopping);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogError(exception, "Falló un pedido de la app por contestar");
        }
        catch (OperationCanceledException)
        {
            // El servidor se está apagando: lo pendiente sigue en la base.
        }
    }

    private async Task<List<Answer>> ClaimAsync(Guid businessId, CancellationToken cancellationToken)
    {
        await using var db = database.Open(businessId);
        return await db.InTransactionAsync(
            async token =>
            {
                var now = clock.GetUtcNow();
                var oldest = now - NoticeRules.Lifetime;
                var answered = await db.Set<PickupRequest>()
                    .FromSql(
                        $"""
                        SELECT * FROM pickup_request
                        WHERE notified_at IS NULL AND status IN ('accepted', 'rejected', 'expired') AND resolved_at > {oldest}
                        FOR UPDATE SKIP LOCKED
                        """)
                    .ToListAsync(token);
                if (answered.Count == 0)
                {
                    return [];
                }

                answered.ForEach(pickup => pickup.NotifiedAt = now);
                await db.SaveChangesAsync(token);
                var ids = answered.ConvertAll(pickup => pickup.Id);
                var found = await (
                    from pickup in db.Set<PickupRequest>()
                    join subscription in db.Set<PushSubscription>() on pickup.VisitorId equals subscription.VisitorId
                    where ids.Contains(pickup.Id) && subscription.DisabledAt == null
                    select new { Pickup = pickup, Subscription = subscription }).AsNoTracking().ToListAsync(token);
                if (found.Count == 0)
                {
                    return [];
                }

                var business = await db.Set<Business>().AsNoTracking().SingleAsync(token);
                var keys = new VapidKeys(business.VapidPublicKey, secrets.Open(business.Id, business.VapidPrivateKeyEncrypted));
                return found.ConvertAll(one => new Answer(
                    one.Subscription.Id,
                    new PushTarget(one.Subscription.Endpoint, one.Subscription.P256dh, one.Subscription.Auth),
                    keys,
                    Write(business, one.Pickup)));
            },
            cancellationToken);
    }

    /// <summary>Solo la tienda, la respuesta y el enlace. Nunca productos, dinero ni el nombre del cliente.</summary>
    private static PushMessage Write(Business business, PickupRequest pickup)
    {
        var (title, body) = pickup.Status switch
        {
            PickupStatus.Accepted => ("¡Pedido aceptado!", $"{business.Name} lo tiene como a las {TimeIn(business, pickup.PromisedAt!.Value)}"),
            PickupStatus.Rejected => ("No pudieron tomar tu pedido", $"{business.Name}: {pickup.RejectReason}"),
            _ => ("No contestaron tu pedido", $"{business.Name} no contestó a tiempo. No tienes que pagar nada."),
        };
        return new PushMessage(title, body, $"/{business.Slug}/p/{pickup.PublicToken}", Base64Url.EncodeToString(pickup.Id.ToByteArray()));
    }

    private static string TimeIn(Business business, DateTimeOffset at)
    {
        var time = new StoreClock(business.Timezone).TimeOf(at);
        return string.Create(CultureInfo.InvariantCulture, $"{time:h:mm} {(time.Hour < 12 ? "a.m." : "p.m.")}");
    }

    private async Task SendAsync(Guid businessId, Answer answer, CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            var result = await push.SendAsync(answer.Target, answer.Keys, answer.Message, NoticeRules.Lifetime, cancellationToken);
            switch (result.Outcome)
            {
                case PushOutcome.TryAgain when attempt < NoticeRules.MaxAttempts:
                    await Task.Delay(NoticeRules.WaitAfter(attempt), clock, cancellationToken);
                    continue;
                case PushOutcome.Gone:
                    await DisableAsync(businessId, answer.SubscriptionId, cancellationToken);
                    return;
                case PushOutcome.Sent:
                    return;
                default:
                    logger.LogWarning("Una respuesta no llegó: {Detail}", result.Detail);
                    return;
            }
        }
    }

    private async Task DisableAsync(Guid businessId, Guid subscriptionId, CancellationToken cancellationToken)
    {
        await using var db = database.Open(businessId);
        var now = clock.GetUtcNow();
        await db.InTransactionAsync(
            token => db.Set<PushSubscription>().Where(entity => entity.Id == subscriptionId)
                .ExecuteUpdateAsync(set => set.SetProperty(entity => entity.DisabledAt, now), token),
            cancellationToken);
    }
}
