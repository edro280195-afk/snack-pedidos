using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Supplies;

/// <summary>
/// Dinero que salió de la caja para comprar y del que todavía faltan cuentas. Lo que se sacó practicando deja de contar
/// cuando el negocio empieza de verdad: ese dinero nunca existió.
/// </summary>
/// <param name="Left">Lo que falta explicar: todo o, si la compra ya se anotó, lo que sobró y no ha regresado.</param>
/// <param name="IsBought">Ya se sabe qué se compró. Solo falta recibir el sobrante.</param>
internal sealed record PendingCash(CashMovement Movement, decimal Left, bool IsBought)
{
    public static async Task<PendingCash?> FindAsync(AppDbContext db, Guid movementId, CancellationToken cancellationToken) =>
        (await ReadAsync(db, movement => movement.Id == movementId, cancellationToken)).SingleOrDefault();

    /// <summary>De la más vieja a la más nueva, aunque sean de otro día.</summary>
    public static Task<List<PendingCash>> ReadAsync(AppDbContext db, CancellationToken cancellationToken) =>
        ReadAsync(db, movement => true, cancellationToken);

    private static async Task<List<PendingCash>> ReadAsync(
        AppDbContext db, Expression<Func<CashMovement, bool>> filter, CancellationToken cancellationToken)
    {
        var settlements = db.Set<CashSettlement>();
        var found = await (
            from movement in db.Set<CashMovement>().Where(filter)
            where movement.NeedsPurchase
                && !settlements.Any(done => done.CashMovementId == movement.Id && !done.AwaitsReturn)
                && db.Set<SalesDay>().Any(day => day.Id == movement.SalesDayId
                    && (!day.IsPractice || db.Set<Business>().Any(business => business.PracticeEndedAt == null)))
            join waiting in settlements on movement.Id equals waiting.CashMovementId into waits
            from waiting in waits.DefaultIfEmpty()
            join purchase in db.Set<Purchase>() on waiting.PurchaseId equals purchase.Id into purchases
            from purchase in purchases.DefaultIfEmpty()
            orderby movement.CreatedAt, movement.Id
            select new { Movement = movement, Spent = (decimal?)purchase.Total })
            .AsNoTracking().ToListAsync(cancellationToken);
        return found.ConvertAll(row => new PendingCash(row.Movement, row.Movement.Amount - (row.Spent ?? 0), row.Spent is not null));
    }
}
