using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Supplies;

/// <summary>La única puerta para cambiar cuánto hay de algo: cada cambio deja su movimiento.</summary>
internal static class StockBook
{
    /// <summary>
    /// Suma o resta. Lo que pasó antes del último conteo no mueve la existencia, porque quien contó ya vio el estante así:
    /// solo explica parte de la diferencia. Sucede cuando un mostrador vendió sin internet y sus ventas llegan después.
    /// </summary>
    public static async Task AddAsync(AppDbContext db, IReadOnlyCollection<StockMovement> movements, CancellationToken cancellationToken)
    {
        var ids = movements.Select(movement => movement.SupplyId).Distinct().ToList();
        if (ids.Count == 0)
        {
            return;
        }

        var supplies = await db.Set<Supply>().Where(supply => ids.Contains(supply.Id)).ToDictionaryAsync(supply => supply.Id, cancellationToken);
        foreach (var movement in movements)
        {
            var supply = supplies[movement.SupplyId];
            if (movement.CreatedAt < supply.LastCountedAt)
            {
                var count = await db.Set<StockMovement>()
                    .Where(entity => entity.SupplyId == supply.Id && entity.Kind == StockMovementKind.Count && entity.CreatedAt >= movement.CreatedAt)
                    .OrderBy(entity => entity.CreatedAt)
                    .FirstAsync(cancellationToken);
                count.Quantity -= movement.Quantity;
            }
            else
            {
                supply.EstimatedStock += movement.Quantity;
            }
        }

        db.AddRange(movements);
    }

    /// <summary>El número real reemplaza al estimado y la diferencia queda registrada.</summary>
    public static void Count(AppDbContext db, Supply supply, decimal counted, Guid staffMemberId, DateTimeOffset at)
    {
        db.Add(new StockMovement
        {
            SupplyId = supply.Id,
            Kind = StockMovementKind.Count,
            Quantity = counted - supply.EstimatedStock,
            StaffMemberId = staffMemberId,
            CreatedAt = at,
        });
        supply.EstimatedStock = counted;
        supply.LastCountedAt = at;
    }
}
