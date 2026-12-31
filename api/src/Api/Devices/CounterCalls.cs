using System.Globalization;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Customers;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Push;

namespace SnackPedidos.Api.Devices;

/// <summary>
/// Llama a los mostradores de una tienda cuando alguien ordena desde la app, aunque la tableta esté dormida o en otra cosa.
/// Con la app a la vista, la tableta no hace caso de esto: ya se enteró por su cuenta.
/// </summary>
public sealed class CounterCalls(
    BusinessDatabase database, TabletPushClient push, TimeProvider clock, IHostApplicationLifetime lifetime, ILogger<CounterCalls> logger)
{
    /// <summary>Alguien espera respuesta: suena hasta que la atiendan.</summary>
    public const string Waiting = "waiting";

    /// <summary>Ya se contestó en otro equipo o el cliente se arrepintió: deja de sonar.</summary>
    public const string Answered = "answered";

    /// <summary>Nadie contestó. La tienda deja de recibir pedidos hasta que alguien abra la app, y hay que decirlo.</summary>
    public const string Missed = "missed";

    /// <summary>Un pedido espera cinco minutos: los reintentos no pueden tardar.</summary>
    private static readonly TimeSpan[] Waits = [TimeSpan.FromSeconds(2), TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(15)];

    /// <summary>Saber que se perdió uno sirve todavía un rato después.</summary>
    private static readonly TimeSpan MissedLifetime = TimeSpan.FromMinutes(30);

    private sealed record Counter(Guid DeviceId, string Token, DateTimeOffset? LastSeenAt)
    {
        /// <summary>
        /// Hace rato que no da señal. A la que está en uso no se le manda urgente: no lo necesita, y si lo urgente no termina en
        /// un aviso en pantalla, Google deja de despertar a esa tableta. A la dormida también hay que despertarla para que se
        /// calle: con la pantalla bloqueada, Android la regresa al ahorro aunque esté sonando.
        /// </summary>
        public bool IsAsleep(DateTimeOffset now) => LastSeenAt is not { } seen || now - seen > CustomerMenu.CounterPatience;
    }

    /// <summary>Sin la cuenta de Firebase no se puede despertar a nadie.</summary>
    public bool IsOn => push.IsOn;

    public void Ring(Guid businessId, Guid pickupId, DateTimeOffset expiresAt) => Run(async token =>
    {
        async Task<bool> IsWaitingAsync(CancellationToken cancellationToken)
        {
            await using var db = database.Open(businessId);
            return await db.InTransactionAsync(
                inner => db.Set<PickupRequest>().AnyAsync(pickup => pickup.Id == pickupId && pickup.Status == PickupStatus.Pending, inner),
                cancellationToken);
        }

        await CallAsync(businessId, Waiting, pickupId, () => expiresAt - clock.GetUtcNow(), IsWaitingAsync, token);
    });

    public void Hush(Guid businessId, IReadOnlyList<Guid> pickupIds) => Run(token => Task.WhenAll(
        pickupIds.Select(id => CallAsync(businessId, Answered, id, () => PickupRequest.Patience, stillMatters: null, token))));

    public void TellMissed(Guid businessId, IReadOnlyList<Guid> pickupIds) => Run(token => Task.WhenAll(
        pickupIds.Select(id => CallAsync(businessId, Missed, id, () => MissedLifetime, stillMatters: null, token))));

    private void Run(Func<CancellationToken, Task> work)
    {
        if (IsOn)
        {
            _ = RunAsync(work, lifetime.ApplicationStopping);
        }
    }

    private async Task RunAsync(Func<CancellationToken, Task> work, CancellationToken cancellationToken)
    {
        try
        {
            await work(cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            logger.LogError(exception, "No se pudo llamar a los mostradores");
        }
        catch (OperationCanceledException)
        {
            // El servidor se está apagando. El pedido sigue en la base y la tableta lo ve al abrirse.
        }
    }

    private async Task CallAsync(
        Guid businessId, string kind, Guid pickupId, Func<TimeSpan> left,
        Func<CancellationToken, Task<bool>>? stillMatters, CancellationToken cancellationToken)
    {
        await using var db = database.Open(businessId);
        var counters = await db.InTransactionAsync(
            token => db.Set<Device>()
                .Where(device => device.Role == DeviceRole.Counter && device.RevokedAt == null && device.AlertToken != null)
                .Select(device => new Counter(device.Id, device.AlertToken!, device.LastSeenAt))
                .ToListAsync(token),
            cancellationToken);
        await Task.WhenAll(counters.Select(async counter =>
        {
            for (var attempt = 0; ; attempt++)
            {
                var time = left();
                if (time <= TimeSpan.Zero)
                {
                    return;
                }

                // Lleva el equipo: si esa tableta ya trabaja en otra tienda, no le hace caso.
                var data = new Dictionary<string, string>
                {
                    ["kind"] = kind,
                    ["device"] = counter.DeviceId.ToString(),
                    ["pickup"] = pickupId.ToString(),
                    ["seconds"] = ((int)time.TotalSeconds).ToString(CultureInfo.InvariantCulture),
                };
                var result = await push.SendAsync(counter.Token, new TabletMessage(data, time, counter.IsAsleep(clock.GetUtcNow())), cancellationToken);
                if (result.Outcome == PushOutcome.Gone)
                {
                    await ForgetAsync(businessId, counter, cancellationToken);
                }

                if (result.Outcome != PushOutcome.TryAgain || attempt == Waits.Length)
                {
                    if (result.Outcome is not (PushOutcome.Sent or PushOutcome.Gone))
                    {
                        logger.LogWarning("Una tableta no recibió la llamada: {Detail}", result.Detail);
                    }

                    return;
                }

                await Task.Delay(Waits[attempt], clock, cancellationToken);
                if (stillMatters is not null && !await stillMatters(cancellationToken))
                {
                    return;
                }
            }
        }));
    }

    /// <summary>Ya no se le puede llamar, así que deja de contar para recibir pedidos. Si mientras se registró otra vez, no se toca.</summary>
    private async Task ForgetAsync(Guid businessId, Counter counter, CancellationToken cancellationToken)
    {
        await using var db = database.Open(businessId);
        await db.InTransactionAsync(
            token => db.Set<Device>().Where(device => device.Id == counter.DeviceId && device.AlertToken == counter.Token)
                .ExecuteUpdateAsync(set => set.SetProperty(device => device.AlertToken, (string?)null), token),
            cancellationToken);
    }
}
