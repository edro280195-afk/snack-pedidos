using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Sync;

/// <summary>Un movimiento del pedido, ya redactado.</summary>
public sealed record OrderHistoryEntry(Guid Id, DateTimeOffset At, string? Person, string? Device, string Summary);

/// <summary>Quién hizo qué en un pedido y a qué hora. Se pide aparte porque casi nunca se consulta.</summary>
public sealed class OrderHistoryReader(AppDbContext db)
{
    /// <returns>Nulo si el negocio no tiene ese pedido.</returns>
    public Task<IReadOnlyList<OrderHistoryEntry>?> ReadAsync(Guid orderId, CancellationToken cancellationToken) =>
        db.InTransactionAsync<IReadOnlyList<OrderHistoryEntry>?>(
            async token => await db.Set<CustomerOrder>().AnyAsync(order => order.Id == orderId, token)
                ? await (
                    from entry in db.Set<OrderEvent>()
                    join person in db.Set<StaffMember>() on entry.StaffMemberId equals person.Id into people
                    from person in people.DefaultIfEmpty()
                    join device in db.Set<Device>() on entry.DeviceId equals device.Id into devices
                    from device in devices.DefaultIfEmpty()
                    where entry.OrderId == orderId
                    orderby entry.CreatedAt, entry.Id
                    select new OrderHistoryEntry(
                        entry.Id,
                        entry.CreatedAt,
                        person == null ? null : person.Name,
                        device == null ? null : device.Name,
                        entry.Summary)).ToListAsync(token)
                : null,
            cancellationToken);
}
