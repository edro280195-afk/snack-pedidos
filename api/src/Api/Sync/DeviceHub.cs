using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;
using SnackPedidos.Api.Access;

namespace SnackPedidos.Api.Sync;

/// <summary>
/// Avisa a las pantallas de un negocio que algo cambió. No tiene métodos que el equipo pueda llamar: el grupo lo decide
/// la credencial y los cambios entran solo como comandos.
/// </summary>
public sealed class DeviceHub(DeviceConnections connections) : Hub
{
    public const string Path = "/hubs/device";
    public const string ChangedEvent = "changed";

    public static string GroupFor(Guid businessId) => $"negocio:{businessId:N}";

    public override async Task OnConnectedAsync()
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, GroupFor(Read(CredentialHandler.BusinessClaim)));
        connections.Add(Read(CredentialHandler.DeviceClaim), Context);
        await base.OnConnectedAsync();
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        connections.Remove(Context);
        return base.OnDisconnectedAsync(exception);
    }

    private Guid Read(string claim) => Guid.Parse(Context.User!.FindFirst(claim)!.Value);
}

/// <summary>Conexiones en vivo por equipo, para cortarlas en cuanto se desvincula.</summary>
public sealed class DeviceConnections
{
    private readonly ConcurrentDictionary<string, (Guid DeviceId, HubCallerContext Context)> _open = new();

    public void Add(Guid deviceId, HubCallerContext context) => _open[context.ConnectionId] = (deviceId, context);

    public void Remove(HubCallerContext context) => _open.TryRemove(context.ConnectionId, out _);

    public void Drop(Guid deviceId)
    {
        foreach (var connection in _open.Values.Where(connection => connection.DeviceId == deviceId))
        {
            connection.Context.Abort();
        }
    }
}

/// <param name="OrderIds">Pedidos que cambiaron. El contenido se pide con "changes", que ya sabe qué puede ver cada equipo.</param>
public sealed record ChangedMessage(long Revision, IReadOnlyCollection<Guid> OrderIds);

public sealed class DeviceNotifier(IHubContext<DeviceHub> hub, ILogger<DeviceNotifier> logger)
{
    public async Task ChangedAsync(Guid businessId, long revision, IReadOnlyCollection<Guid> orderIds)
    {
        try
        {
            await hub.Clients.Group(DeviceHub.GroupFor(businessId))
                .SendAsync(DeviceHub.ChangedEvent, new ChangedMessage(revision, orderIds));
        }
        catch (Exception exception)
        {
            // El cambio ya está guardado: responder con error haría creer que no. Cada equipo se empareja en su "ping".
            logger.LogError(exception, "No se pudo avisar la revisión {Revision}", revision);
        }
    }
}
