using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Commands;

/// <summary>Lee y guarda un pedido completo. Debe usarse dentro de una transacción.</summary>
public static class TicketStore
{
    public static async Task<OrderTicket?> FindAsync(AppDbContext db, Guid orderId, CancellationToken cancellationToken)
    {
        var order = await db.Set<CustomerOrder>().SingleOrDefaultAsync(entity => entity.Id == orderId, cancellationToken);
        if (order is null)
        {
            return null;
        }

        var items = await db.Set<OrderItem>()
            .Where(item => item.OrderId == orderId)
            .OrderBy(item => item.SortOrder)
            .ToListAsync(cancellationToken);
        var options = await db.Set<OrderItemOption>()
            .Where(option => db.Set<OrderItem>().Any(item => item.Id == option.OrderItemId && item.OrderId == orderId))
            .OrderBy(option => option.SortOrder)
            .ToListAsync(cancellationToken);
        var payments = await db.Set<Payment>()
            .Where(payment => payment.OrderId == orderId)
            .OrderBy(payment => payment.CreatedAt)
            .ToListAsync(cancellationToken);

        var byItem = options.ToLookup(option => option.OrderItemId);
        return new OrderTicket(order, items.Select(item => new TicketItem(item, byItem[item.Id])), payments);
    }

    /// <summary>Apunta lo nuevo y lo que se quitó. Los cambios a lo que ya existía los detecta EF.</summary>
    public static void Track(AppDbContext db, OrderTicket ticket)
    {
        AddIfNew(db, ticket.Order);
        foreach (var line in ticket.Items)
        {
            AddIfNew(db, line.Item);
            foreach (var option in line.Options)
            {
                AddIfNew(db, option);
            }
        }

        foreach (var payment in ticket.Payments)
        {
            AddIfNew(db, payment);
        }

        var kept = ticket.Items.SelectMany(line => line.Options).ToHashSet();
        foreach (var removed in db.ChangeTracker.Entries<OrderItemOption>().Where(entry => !kept.Contains(entry.Entity)).ToList())
        {
            removed.State = EntityState.Deleted;
        }
    }

    private static void AddIfNew<TEntity>(AppDbContext db, TEntity entity)
        where TEntity : class
    {
        if (db.Entry(entity).State == EntityState.Detached)
        {
            db.Add(entity);
        }
    }
}
