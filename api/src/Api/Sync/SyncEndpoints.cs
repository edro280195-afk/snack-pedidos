using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Sync;

/// <summary>
/// Por aquí se emparejan las pantallas. Basta la credencial del equipo: lo pendiente se sincroniza aunque nadie haya
/// entrado todavía. El permiso de cada persona se revisa comando por comando.
/// </summary>
public static class SyncEndpoints
{
    private const int MaxConnectivityEvents = 100;
    private static readonly TimeSpan LivePassLifetime = TimeSpan.FromMinutes(1);

    public static void MapSync(this IEndpointRouteBuilder routes)
    {
        var device = routes.MapGroup("/api/device").RequireDevice();
        device.MapGet("/ping", PingAsync);
        device.MapGet("/snapshot", SnapshotAsync);
        device.MapGet("/changes", ChangesAsync);
        device.MapPost("/commands", CommandsAsync);
        device.MapPost("/live-pass", LivePassFor);
        device.MapPost("/connectivity", ConnectivityAsync);
        device.MapGet("/orders/{id:guid}/history", HistoryAsync).RequirePermission(Permission.Sell);
        routes.MapHub<DeviceHub>(DeviceHub.Path).RequireDevice();
    }

    private static async Task<IResult> PingAsync(StateReader state, CancellationToken cancellationToken) =>
        Results.Ok(await state.PingAsync(cancellationToken));

    /// <summary>Lo usa la app instalada. El navegador se identifica solo, con su cookie.</summary>
    private static LivePass LivePassFor(CurrentAccess access, CredentialService credentials, TimeProvider clock) =>
        new(credentials.IssueLivePass(access.BusinessId, access.RequiredDevice.Id, clock.GetUtcNow() + LivePassLifetime));

    /// <summary>Se avisa después, cuando ya volvió. Repetir el mismo aviso no lo registra dos veces.</summary>
    private static async Task<IResult> ConnectivityAsync(
        ConnectivityRequest request, CurrentAccess access, AppDbContext db, TimeProvider clock, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        if (request.Events.Count is 0 or > MaxConnectivityEvents
            || request.Events.Any(entry => entry is null || entry.Id == Guid.Empty || entry.PendingCommands < 0 || entry.CameBackAt < entry.WentOfflineAt)
            || request.Events.DistinctBy(entry => entry.Id).Count() != request.Events.Count)
        {
            return Problems.Invalid("No se entendió el registro");
        }

        await db.InTransactionAsync(
            async token =>
            {
                foreach (var entry in request.Events)
                {
                    // El reloj de la tableta puede ir adelantado.
                    var cameBackAt = Earliest(entry.CameBackAt.ToUniversalTime(), now);
                    var wentOfflineAt = Earliest(entry.WentOfflineAt.ToUniversalTime(), cameBackAt);
                    await db.Database.ExecuteSqlAsync(
                        $"""
                        INSERT INTO connectivity_event (id, business_id, device_id, went_offline_at, came_back_at, pending_commands)
                        VALUES ({entry.Id}, {access.BusinessId}, {access.RequiredDevice.Id}, {wentOfflineAt}, {cameBackAt}, {entry.PendingCommands})
                        ON CONFLICT DO NOTHING
                        """,
                        token);
                }

                return request.Events.Count;
            },
            cancellationToken);
        return Results.NoContent();
    }

    private static DateTimeOffset Earliest(DateTimeOffset one, DateTimeOffset other) => one < other ? one : other;

    private static async Task<IResult> SnapshotAsync(CurrentAccess access, StateReader state, CancellationToken cancellationToken) =>
        access.RequiredDevice.Role == DeviceRole.Tv
            ? Results.Ok(await state.ReadTvAsync(cancellationToken))
            : Results.Ok(await state.ReadAsync(null, cancellationToken));

    private static async Task<IResult> ChangesAsync(
        long since, CurrentAccess access, StateReader state, CancellationToken cancellationToken)
    {
        // La tele muestra pocos datos y todos a la vez: siempre recibe el tablero completo.
        if (access.RequiredDevice.Role == DeviceRole.Tv)
        {
            return Results.Ok(await state.ReadTvAsync(cancellationToken));
        }

        return since >= 0 && await state.ReadAsync(since, cancellationToken) is { } changes
            ? Results.Ok(changes)
            : Problems.Conflict("snapshot_required", "Vuelve a cargar los pedidos");
    }

    /// <summary>El historial dice cuánto se cobró: solo se ve donde se cobra.</summary>
    private static async Task<IResult> HistoryAsync(
        Guid id, CurrentAccess access, OrderHistoryReader history, CancellationToken cancellationToken)
    {
        if (access.RequiredDevice.Role != DeviceRole.Counter)
        {
            return Problems.Forbidden("wrong_device", "Eso se ve en el mostrador");
        }

        return await history.ReadAsync(id, cancellationToken) is { } entries
            ? Results.Ok(entries)
            : Problems.NotFound("No encontramos ese pedido");
    }

    private static async Task<IResult> CommandsAsync(
        CommandBatch batch, CommandProcessor processor, CancellationToken cancellationToken) =>
        batch.Commands.Count is 0 or > CommandProcessor.MaxCommands
            || batch.Commands.Any(command => command is null || command.CommandId == Guid.Empty)
                ? Problems.Invalid($"Manda de 1 a {CommandProcessor.MaxCommands} cambios")
                : Results.Ok(await processor.ApplyAsync(batch.Commands, cancellationToken));
}
