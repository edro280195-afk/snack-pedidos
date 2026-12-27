using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Supplies;

/// <summary>Registra una compra: suma existencias, actualiza el último precio y la quita de la lista de compras.</summary>
internal static class PurchaseBook
{
    private const int MaxLines = 50;

    /// <param name="cashMovementId">La salida de efectivo, si se pagó con dinero de la caja.</param>
    /// <returns>Nulo si quedó registrada, o el motivo por el que no se puede.</returns>
    public static async Task<Rejection?> AddAsync(
        AppDbContext db, PurchaseRequest request, Guid? cashMovementId, Guid staffMemberId, DateTimeOffset at, CancellationToken cancellationToken)
    {
        var ids = request.Lines.Select(line => line?.SupplyId).OfType<Guid>().Distinct().ToList();
        if (request.PurchaseId == Guid.Empty || request.Lines.Count is 0 or > MaxLines || ids.Count != request.Lines.Count)
        {
            return Rejections.InvalidPayload;
        }

        if (request.Lines.Any(line => !SupplyRules.IsPositiveQuantity(line.Quantity) || !MoneyRules.IsValid(line.Price))
            || !MoneyRules.IsValid(request.Total))
        {
            return Rejections.AmountInvalid;
        }

        var supplies = await db.Set<Supply>().Where(supply => supply.Active && ids.Contains(supply.Id)).ToDictionaryAsync(supply => supply.Id, cancellationToken);
        if (supplies.Count != ids.Count)
        {
            return Rejections.SupplyNotFound;
        }

        if (request.SupplierId is { } supplierId)
        {
            if (!await db.Set<Supplier>().AnyAsync(supplier => supplier.Id == supplierId && supplier.Active, cancellationToken))
            {
                return Rejections.SupplierNotFound;
            }

            await SavePricesAsync(db, supplierId, request.Lines, supplies, cancellationToken);
        }

        db.Add(new Purchase
        {
            Id = request.PurchaseId,
            SupplierId = request.SupplierId,
            Total = request.Total,
            CashMovementId = cashMovementId,
            StaffMemberId = staffMemberId,
            CreatedAt = at,
        });
        db.AddRange(request.Lines.Select(line => new PurchaseLine
        {
            PurchaseId = request.PurchaseId,
            SupplyId = line.SupplyId,
            Quantity = line.Quantity,
            Price = line.Price,
        }));
        await StockBook.AddAsync(
            db,
            [
                .. request.Lines.Select(line => new StockMovement
                {
                    SupplyId = line.SupplyId,
                    Kind = StockMovementKind.Purchase,
                    Quantity = line.Quantity,
                    PurchaseId = request.PurchaseId,
                    StaffMemberId = staffMemberId,
                    CreatedAt = at,
                }),
            ],
            cancellationToken);

        foreach (var item in await db.Set<ShoppingItem>().Where(item => item.DoneAt == null && ids.Contains(item.SupplyId)).ToListAsync(cancellationToken))
        {
            item.DoneAt = at;
        }

        return null;
    }

    private static async Task SavePricesAsync(
        AppDbContext db, Guid supplierId, IReadOnlyList<PurchaseLineRequest> lines, Dictionary<Guid, Supply> supplies, CancellationToken cancellationToken)
    {
        var links = await db.Set<SupplierSupply>().Where(link => link.SupplierId == supplierId).ToDictionaryAsync(link => link.SupplyId, cancellationToken);
        foreach (var line in lines)
        {
            var supply = supplies[line.SupplyId];
            var link = links.GetValueOrDefault(supply.Id) ?? db.Add(new SupplierSupply { SupplierId = supplierId, SupplyId = supply.Id }).Entity;
            link.LastPrice = StockRules.PriceFor(StockRules.PricedQuantity(supply.Unit, supply.PurchaseUnitQuantity), line.Price, line.Quantity);
        }
    }
}
