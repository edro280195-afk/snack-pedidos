using SnackPedidos.Api.Access;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;

namespace SnackPedidos.Api.Sync;

/// <summary>
/// Por aquí se emparejan las pantallas. Basta la credencial del equipo: lo pendiente se sincroniza aunque nadie haya
/// entrado todavía. El permiso de cada persona se revisa comando por comando.
/// </summary>
public static class SyncEndpoints
{
    public static void MapSync(this IEndpointRouteBuilder routes)
    {
        var device = routes.MapGroup("/api/device").RequireDevice();
        device.MapGet("/ping", PingAsync);
        device.MapGet("/snapshot", SnapshotAsync);
        device.MapGet("/changes", ChangesAsync);
        device.MapPost("/commands", CommandsAsync);
        device.MapGet("/orders/{id:guid}/history", HistoryAsync).RequirePermission(Permission.Sell);
        routes.MapHub<DeviceHub>(DeviceHub.Path).RequireDevice();
    }

    private static async Task<IResult> PingAsync(StateReader state, CancellationToken cancellationToken) =>
        Results.Ok(await state.PingAsync(cancellationToken));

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
