using System.Threading.Channels;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Customers;

/// <param name="Reload">Cambió algo del pedido o del menú: hay que volver a pedir la página.</param>
/// <param name="Ahead">Solo se movió la fila: cuántos van antes ahora.</param>
public sealed record OrderChangedMessage(bool Reload, int? Ahead = null);

/// <summary>
/// Avisa a los celulares que tienen abierta su página. Trabaja aparte: la tableta que hizo el cambio no espera. A quien
/// solo se le movió la fila se le manda su nuevo lugar, para que toda la tienda no vuelva a cargar a la vez.
/// </summary>
public sealed class OrderPageUpdates(
    BusinessDatabase database, OrderPageConnections connections, IHubContext<OrderHub> hub, ILogger<OrderPageUpdates> logger)
    : BackgroundService
{
    private sealed record Change(Guid BusinessId, IReadOnlyCollection<Guid> OrderIds, bool Everyone);

    private readonly Channel<Change> _changes = Channel.CreateUnbounded<Change>(new UnboundedChannelOptions { SingleReader = true });

    /// <param name="everyone">Cambió el menú o un ajuste: todas las páginas de la tienda lo muestran.</param>
    public void Changed(Guid businessId, IReadOnlyCollection<Guid> orderIds, bool everyone = false) =>
        _changes.Writer.TryWrite(new Change(businessId, orderIds, everyone));

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var change in _changes.Reader.ReadAllAsync(stoppingToken))
        {
            try
            {
                await AnnounceAsync(change, stoppingToken);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                // La página también consulta por su cuenta: solo se entera un poco después.
                logger.LogError(exception, "No se pudo avisar a las páginas de los clientes");
            }
        }
    }

    private async Task AnnounceAsync(Change change, CancellationToken cancellationToken)
    {
        var watched = connections.OrdersOf(change.BusinessId);
        if (watched.Count == 0)
        {
            return;
        }

        var reload = change.Everyone ? watched : watched.Intersect(change.OrderIds).ToHashSet();
        foreach (var orderId in reload)
        {
            await SendAsync(change.BusinessId, orderId, new OrderChangedMessage(Reload: true), cancellationToken);
        }

        if (watched.Count == reload.Count)
        {
            return;
        }

        foreach (var (orderId, ahead) in await ReadQueueAsync(change.BusinessId, cancellationToken))
        {
            if (watched.Contains(orderId) && !reload.Contains(orderId))
            {
                await SendAsync(change.BusinessId, orderId, new OrderChangedMessage(Reload: false, ahead), cancellationToken);
            }
        }
    }

    private Task SendAsync(Guid businessId, Guid orderId, OrderChangedMessage message, CancellationToken cancellationToken) =>
        hub.Clients.Group(OrderHub.GroupFor(new LinkedOrder(businessId, orderId))).SendAsync(OrderHub.ChangedEvent, message, cancellationToken);

    /// <summary>El lugar de cada pedido abierto en la fila de su día.</summary>
    private async Task<IEnumerable<(Guid OrderId, int Ahead)>> ReadQueueAsync(Guid businessId, CancellationToken cancellationToken)
    {
        await using var db = database.Open(businessId);
        var open = await db.InTransactionAsync(
            token => db.Set<CustomerOrder>()
                .Where(order => order.Status == OrderStatus.Open)
                .OrderBy(order => order.CreatedAt).ThenBy(order => order.Folio)
                .Select(order => new { order.Id, order.SalesDayId })
                .ToListAsync(token),
            cancellationToken);
        return open.GroupBy(order => order.SalesDayId).SelectMany(day => day.Select((order, position) => (order.Id, position)));
    }
}
