using Microsoft.EntityFrameworkCore;
using Npgsql;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Sync;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Supplies;

/// <summary>Quién y a qué hora, y qué se acaba de contar o de comprar.</summary>
public sealed record StockEdit(Guid StaffMemberId, DateTimeOffset At)
{
    public HashSet<Guid> Restocked { get; } = [];
}

/// <summary>
/// Un cambio de insumos hecho por una persona. Hace fila con las ventas para que ninguna cuenta parta de datos viejos,
/// revisa los avisos y les dice a las pantallas que algo cambió.
/// </summary>
public sealed class StockEditor(
    AppDbContext db, CurrentAccess access, DeviceNotifier notifier, TimeProvider clock, ILogger<StockEditor> logger)
{
    /// <summary>Guarda solo si todo salió bien. Lo que se rechaza no deja nada a medias.</summary>
    public async Task<IResult> SaveAsync(Func<StockEdit, CancellationToken, Task<IResult>> change, CancellationToken cancellationToken)
    {
        try
        {
            var (result, revision) = await db.InTransactionAsync(token => ApplyAsync(change, token), cancellationToken);
            if (revision is { } changed)
            {
                await notifier.ChangedAsync(access.BusinessId, changed, []);
            }

            return result;
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException { SqlState: ['2', '2' or '3', ..] } problem)
        {
            logger.LogError("La base rechazó un cambio de insumos: {SqlState} {Constraint}", problem.SqlState, problem.ConstraintName);
            return Problems.Conflict("could_not_save", "No se pudo guardar. Vuelve a hacerlo");
        }
    }

    private async Task<(IResult Result, long? Revision)> ApplyAsync(
        Func<StockEdit, CancellationToken, Task<IResult>> change, CancellationToken cancellationToken)
    {
        var business = await BusinessRow.LockAsync(db, access.BusinessId, cancellationToken);
        var edit = new StockEdit(access.RequiredPerson.StaffMemberId, clock.GetUtcNow());
        var result = await change(edit, cancellationToken);
        if (result is IStatusCodeHttpResult { StatusCode: >= 400 })
        {
            return (result, null);
        }

        await db.SaveChangesAsync(cancellationToken);
        await StockWatch.UpdateAsync(db, edit.At, edit.Restocked, cancellationToken);
        business.Revision++;
        await BusinessRow.SaveRevisionAsync(db, business, cancellationToken);
        return (result, business.Revision);
    }
}
