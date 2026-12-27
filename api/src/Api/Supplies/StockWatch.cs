using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Supplies;

/// <summary>
/// "Quedan como 8. ¿Es cierto?" Abre, actualiza y retira los avisos según lo que hay. Solo pregunta: ni corrige la
/// existencia ni marca nada como agotado.
/// </summary>
internal static class StockWatch
{
    /// <param name="restocked">Lo que se acaba de contar o de comprar: si ya hay suficiente, su aviso termina.</param>
    public static async Task UpdateAsync(
        AppDbContext db, DateTimeOffset now, IReadOnlySet<Guid> restocked, CancellationToken cancellationToken)
    {
        var stock = await StockSnapshot.ReadAsync(db, cancellationToken);
        var current = await db.Set<StockAlert>().Where(alert => alert.ClearedAt == null).ToDictionaryAsync(alert => alert.SupplyId, cancellationToken);
        if (stock.Supplies.Count == 0 && current.Count == 0)
        {
            return;
        }

        var dayOpenedAt = await db.Set<SalesDay>()
            .Where(day => day.ClosedAt == null)
            .Select(day => (DateTimeOffset?)day.OpenedAt)
            .SingleOrDefaultAsync(cancellationToken);
        var toBuy = await db.Set<ShoppingItem>()
            .Where(item => item.DoneAt == null)
            .Select(item => item.SupplyId)
            .ToHashSetAsync(cancellationToken);

        foreach (var supply in stock.Supplies)
        {
            current.Remove(supply.Id, out var alert);
            if (StockRules.LevelOf(stock.AvailableOf(supply.Id), supply.MinStock) is not { } level)
            {
                // Uno contestado se conserva ese día: si se cancela un pedido y entra otro igual, no debe volver a preguntar.
                if (alert is not null
                    && (alert.State == StockAlertState.Open || restocked.Contains(supply.Id) || StockRules.IsFromPreviousDay(alert, dayOpenedAt)))
                {
                    alert.ClearedAt = now;
                }

                continue;
            }

            if (alert is { State: not StockAlertState.Open })
            {
                if (!StockRules.AsksAgain(alert, level, dayOpenedAt, toBuy.Contains(supply.Id)))
                {
                    continue;
                }

                alert.ClearedAt = now;
                alert = null;
            }

            alert ??= db.Add(new StockAlert { SupplyId = supply.Id, CreatedAt = now }).Entity;
            alert.Level = level;
            alert.Estimated = supply.EstimatedStock;
            alert.Reserved = stock.ReservedOf(supply.Id);
        }

        // Los que sobran son de insumos que ya no se usan.
        foreach (var alert in current.Values)
        {
            alert.ClearedAt = now;
        }

        await db.SaveChangesAsync(cancellationToken);
    }
}
