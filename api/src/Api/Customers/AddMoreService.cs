using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Sync;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Customers;

/// <summary>
/// "¿Se te antojó algo más?" Pasa por el mismo turno, las mismas reglas y el mismo historial que un cambio del
/// mostrador, y no cuenta hasta que Cocina lo acepta.
/// </summary>
public sealed class AddMoreService(
    AppDbContext db, CustomerAccess access, DeviceNotifier notifier, OrderPageUpdates pages, TimeProvider clock)
{
    private const string EventType = "request.add";

    /// <returns>Nulo si se pidió, o el motivo por el que no se puede.</returns>
    public async Task<Rejection?> AddAsync(AddMoreRequest request, CancellationToken cancellationToken)
    {
        var (revision, rejection) = await db.InTransactionAsync(token => ApplyAsync(request, token), cancellationToken);
        if (revision is { } changed)
        {
            await notifier.ChangedAsync(access.BusinessId, changed, [access.OrderId]);
            pages.Changed(access.BusinessId, [access.OrderId]);
        }

        return rejection;
    }

    private async Task<(long? Revision, Rejection? Rejection)> ApplyAsync(AddMoreRequest request, CancellationToken cancellationToken)
    {
        var business = await BusinessRow.LockAsync(db, access.BusinessId, cancellationToken);
        if (await db.Set<ProcessedCommand>().AnyAsync(processed => processed.CommandId == request.RequestId, cancellationToken))
        {
            return (null, null);
        }

        var now = clock.GetUtcNow();
        if (!await CustomerMenu.IsCounterThereAsync(db, now, cancellationToken))
        {
            return (null, Rejections.CounterAway);
        }

        var (item, problem) = await CustomerMenu.ReadItemAsync(db, request.ProductId, request.OptionIds, cancellationToken);
        if (item is null)
        {
            return (null, problem);
        }

        if (await TicketStore.FindAsync(db, access.OrderId, cancellationToken) is not { } ticket)
        {
            return (null, Rejections.OrderNotFound);
        }

        if (ticket.Request(item, business.AllowCustomerAddons, now) is { } rejection)
        {
            return (null, rejection);
        }

        business.Revision++;
        ticket.Order.Revision = business.Revision;
        TicketStore.Track(db, ticket);
        db.Add(new OrderEvent
        {
            OrderId = ticket.Order.Id,
            Type = EventType,
            Summary = $"El cliente pidió {CommandText.Name(ticket.Items[^1])}",
            CreatedAt = now,
        });
        db.Add(new ProcessedCommand
        {
            CommandId = request.RequestId,
            Type = EventType,
            OccurredAt = now,
            Result = JsonSerializer.Serialize(new { status = CommandStatus.Applied, business.Revision }, CommandJson.Options),
            CreatedAt = now,
        });
        await db.SaveChangesAsync(cancellationToken);
        await BusinessRow.SaveRevisionAsync(db, business, cancellationToken);
        return (business.Revision, null);
    }
}
