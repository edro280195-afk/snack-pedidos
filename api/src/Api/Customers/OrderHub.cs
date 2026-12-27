using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;

namespace SnackPedidos.Api.Customers;

/// <summary>
/// Conexión en vivo de la página de un pedido. El enlace decide el grupo y no hay nada que el celular pueda llamar.
/// </summary>
public sealed class OrderHub(OrderLinks links, OrderPageConnections connections) : Hub
{
    public const string Path = "/hubs/public";
    public const string ChangedEvent = "orderChanged";

    public static string GroupFor(LinkedOrder order) => $"pedido:{order.BusinessId:N}:{order.OrderId:N}";

    public override async Task OnConnectedAsync()
    {
        var query = Context.GetHttpContext()!.Request.Query;
        var order = await links.FindOrderAsync(query["business"], query["order"], Context.ConnectionAborted);
        if (order is null || !connections.TryAdd(Context.ConnectionId, order))
        {
            Context.Abort();
            return;
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, GroupFor(order));
        await base.OnConnectedAsync();
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        connections.Remove(Context.ConnectionId);
        return base.OnDisconnectedAsync(exception);
    }
}

/// <summary>Qué pedidos se están viendo ahora mismo. Si nadie mira, no hay que calcular ni avisar nada.</summary>
public sealed class OrderPageConnections
{
    /// <summary>Un enlace compartido en un grupo grande no debe acaparar el servidor. Los demás consultan cada 15 segundos.</summary>
    private const int MaxPerOrder = 20;

    private readonly ConcurrentDictionary<string, LinkedOrder> _open = new();

    public bool TryAdd(string connectionId, LinkedOrder order) =>
        _open.Values.Count(other => other == order) < MaxPerOrder && _open.TryAdd(connectionId, order);

    public void Remove(string connectionId) => _open.TryRemove(connectionId, out _);

    public IReadOnlyCollection<Guid> OrdersOf(Guid businessId) =>
        _open.Values.Where(order => order.BusinessId == businessId).Select(order => order.OrderId).ToHashSet();
}
