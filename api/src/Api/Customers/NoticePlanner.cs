using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Customers;

/// <summary>
/// Programa los avisos de un pedido en cuanto queda listo y los cancela si deja de estarlo. Va en la misma transacción
/// que el cambio: nunca hay un aviso de algo que no se guardó. Mira lo que está por guardarse, así que ningún comando,
/// ni los que se agreguen después, tiene que acordarse de avisar.
/// </summary>
internal static class NoticePlanner
{
    /// <returns>A qué hora toca enviarlos. Vacío si no hay a quién avisar.</returns>
    public static async Task<DateTimeOffset?> UpdateAsync(AppDbContext db, DateTimeOffset now, CancellationToken cancellationToken)
    {
        DateTimeOffset? due = null;
        foreach (var entry in db.ChangeTracker.Entries<CustomerOrder>().Where(EnteredOrLeftReady).ToList())
        {
            due = await UpdateAsync(db, entry.Entity, now, cancellationToken) ?? due;
        }

        return due;
    }

    private static bool EnteredOrLeftReady(EntityEntry<CustomerOrder> entry)
    {
        var status = entry.Property(order => order.Status);
        return entry.State == EntityState.Modified
            && status.OriginalValue != status.CurrentValue
            && (status.OriginalValue == OrderStatus.Ready || status.CurrentValue == OrderStatus.Ready);
    }

    private static async Task<DateTimeOffset?> UpdateAsync(
        AppDbContext db, CustomerOrder order, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var orderId = order.Id;

        // Si uno se está enviando en este instante, espera a saber cómo quedó.
        var planned = await db.Set<Notice>()
            .FromSql($"SELECT * FROM notice WHERE order_id = {orderId} FOR UPDATE")
            .ToListAsync(cancellationToken);
        if (order.Status != OrderStatus.Ready)
        {
            foreach (var notice in planned.Where(notice => notice.Status == NoticeStatus.Queued))
            {
                notice.Status = NoticeStatus.Cancelled;
            }

            return null;
        }

        // Se marcó sin internet y apenas llegó: el cliente ya lo recogió o ya se lo dijeron.
        if (now - order.ReadyAt > NoticeRules.Lifetime)
        {
            return null;
        }

        var subscriptions = await (
            from follower in db.Set<OrderFollower>()
            join subscription in db.Set<PushSubscription>() on follower.VisitorId equals subscription.VisitorId
            where follower.OrderId == orderId && subscription.DisabledAt == null
            select subscription.Id).ToListAsync(cancellationToken);
        var sendAfter = now + NoticeRules.Delay;
        var added = false;
        foreach (var subscriptionId in subscriptions)
        {
            if (planned.Count(notice => notice.PushSubscriptionId == subscriptionId && notice.Status != NoticeStatus.Cancelled) < NoticeRules.MaxPerOrder)
            {
                db.Add(new Notice { OrderId = orderId, PushSubscriptionId = subscriptionId, Status = NoticeStatus.Queued, SendAfter = sendAfter });
                added = true;
            }
        }

        return added ? sendAfter : null;
    }
}
