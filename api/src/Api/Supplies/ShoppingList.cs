using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Supplies;

internal static class ShoppingList
{
    /// <summary>Lo agrega con el proveedor de siempre. Si ya estaba, lo deja como está.</summary>
    public static async Task<ShoppingItem> AddAsync(AppDbContext db, Guid supplyId, DateTimeOffset at, CancellationToken cancellationToken) =>
        await FindAsync(db, supplyId, cancellationToken)
        ?? db.Add(new ShoppingItem
        {
            SupplyId = supplyId,
            SupplierId = await FindUsualSupplierAsync(db, supplyId, cancellationToken),
            CreatedAt = at,
        }).Entity;

    public static async Task RemoveAsync(AppDbContext db, Guid supplyId, DateTimeOffset at, CancellationToken cancellationToken)
    {
        if (await FindAsync(db, supplyId, cancellationToken) is { } item)
        {
            item.DoneAt = at;
        }
    }

    private static Task<ShoppingItem?> FindAsync(AppDbContext db, Guid supplyId, CancellationToken cancellationToken) =>
        db.Set<ShoppingItem>().SingleOrDefaultAsync(item => item.SupplyId == supplyId && item.DoneAt == null, cancellationToken);

    /// <summary>A quien se le compró la última vez. Si todavía no se le compra a nadie, el primero que lo vende.</summary>
    private static Task<Guid?> FindUsualSupplierAsync(AppDbContext db, Guid supplyId, CancellationToken cancellationToken) => (
        from link in db.Set<SupplierSupply>()
        join supplier in db.Set<Supplier>() on link.SupplierId equals supplier.Id
        where link.SupplyId == supplyId && supplier.Active
        let lastBought = (
            from line in db.Set<PurchaseLine>()
            join purchase in db.Set<Purchase>() on line.PurchaseId equals purchase.Id
            where line.SupplyId == supplyId && purchase.SupplierId == supplier.Id
            select (DateTimeOffset?)purchase.CreatedAt).Max()
        orderby lastBought == null, lastBought descending, supplier.Name
        select (Guid?)supplier.Id).FirstOrDefaultAsync(cancellationToken);
}
