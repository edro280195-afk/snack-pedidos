using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Supplies;

/// <summary>
/// Descuenta los insumos de lo que se prepara. Va en la misma transacción que el cambio del pedido y mira lo que está por
/// guardarse, así que ningún comando, ni los que se agreguen después, tiene que acordarse de descontar.
/// </summary>
internal static class StockUsage
{
    private sealed record Change(OrderItem Item, ItemStock Before, ItemStock After);

    public static async Task RegisterAsync(AppDbContext db, Guid staffMemberId, DateTimeOffset at, CancellationToken cancellationToken)
    {
        var orders = db.ChangeTracker.Entries<CustomerOrder>().ToDictionary(entry => entry.Entity.Id);
        var changes = db.ChangeTracker.Entries<OrderItem>()
            .Where(entry => entry.State is EntityState.Unchanged or EntityState.Modified)
            .Select(entry => Compare(entry, orders[entry.Entity.OrderId]))
            .Where(change => change.Before != change.After)
            .ToList();
        if (changes.Count == 0)
        {
            return;
        }

        var ids = changes.ConvertAll(change => change.Item.Id);
        var registered = await db.Set<StockMovement>()
            .Where(movement => movement.OrderItemId != null && ids.Contains(movement.OrderItemId.Value))
            .GroupBy(movement => new { ItemId = movement.OrderItemId!.Value, movement.SupplyId, IsWaste = movement.Kind == StockMovementKind.Waste })
            .Select(group => new
            {
                group.Key.ItemId,
                group.Key.SupplyId,
                group.Key.IsWaste,
                Quantity = group.Sum(movement => movement.Quantity),
                LastAt = group.Max(movement => movement.CreatedAt),
            })
            .Where(line => line.Quantity != 0)
            .ToListAsync(cancellationToken);
        var recipes = changes.Exists(change => change.Before == ItemStock.Untouched)
            ? await ReadRecipesAsync(db, changes, cancellationToken)
            : new RecipeBook([]);

        var movements = new List<StockMovement>();
        foreach (var (item, before, after) in changes)
        {
            if (before == ItemStock.Untouched)
            {
                foreach (var (supplyId, quantity) in recipes.UsageOf(item.ProductId, OptionsOf(db, item)))
                {
                    Add(item, supplyId, StockMovementKind.Use, -quantity, at);
                }

                continue;
            }

            // Se regresa exactamente lo que se anotó: la receta pudo cambiar mientras tanto.
            foreach (var line in registered.Where(line => line.ItemId == item.Id))
            {
                var undo = line.IsWaste ? StockMovementKind.Waste : StockMovementKind.UndoUse;
                if (after == ItemStock.Untouched)
                {
                    // Nunca se usó, así que se corrige en su momento: si alguien contó después, ese número ya era el bueno.
                    Add(item, line.SupplyId, undo, -line.Quantity, line.LastAt);
                    continue;
                }

                Add(item, line.SupplyId, undo, -line.Quantity, at);
                Add(item, line.SupplyId, after == ItemStock.Wasted ? StockMovementKind.Waste : StockMovementKind.Use, line.Quantity, at);
            }
        }

        await StockBook.AddAsync(db, movements, cancellationToken);

        void Add(OrderItem item, Guid supplyId, StockMovementKind kind, decimal quantity, DateTimeOffset when) =>
            movements.Add(new StockMovement
            {
                SupplyId = supplyId,
                Kind = kind,
                Quantity = quantity,
                OrderItemId = item.Id,
                StaffMemberId = staffMemberId,
                CreatedAt = when,
            });
    }

    private static Change Compare(EntityEntry<OrderItem> entry, EntityEntry<CustomerOrder> order)
    {
        var item = entry.Entity;
        return new Change(
            item,
            StockRules.StockOf(
                order.Property(entity => entity.Status).OriginalValue,
                entry.Property(entity => entity.DoneAt).OriginalValue,
                entry.Property(entity => entity.CancelledAt).OriginalValue),
            StockRules.StockOf(order.Entity.Status, item.DoneAt, item.CancelledAt));
    }

    private static IEnumerable<ChosenOption> OptionsOf(AppDbContext db, OrderItem item) =>
        db.Set<OrderItemOption>().Local
            .Where(option => option.OrderItemId == item.Id)
            .Select(option => new ChosenOption(option.OptionItemId, option.Kind));

    private static async Task<RecipeBook> ReadRecipesAsync(AppDbContext db, List<Change> changes, CancellationToken cancellationToken)
    {
        var productIds = changes.Select(change => (Guid?)change.Item.ProductId).Distinct().ToList();
        var optionIds = changes.SelectMany(change => OptionsOf(db, change.Item)).Select(option => (Guid?)option.OptionItemId).Distinct().ToList();
        return new RecipeBook(await (
            from line in db.Set<RecipeLine>()
            join supply in db.Set<Supply>() on line.SupplyId equals supply.Id
            where supply.Active && (productIds.Contains(line.ProductId) || optionIds.Contains(line.OptionItemId))
            select line).AsNoTracking().ToListAsync(cancellationToken));
    }
}
