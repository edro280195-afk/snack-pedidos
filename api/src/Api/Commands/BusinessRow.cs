using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Commands;

/// <summary>
/// La fila del negocio hace de turno: quien va a cambiar un pedido la bloquea primero, así dos cambios a la vez hacen
/// fila y cada uno recibe su propia revisión.
/// </summary>
internal static class BusinessRow
{
    public static Task<Business> LockAsync(AppDbContext db, Guid businessId, CancellationToken cancellationToken) =>
        db.Set<Business>()
            .FromSql($"SELECT * FROM business WHERE id = {businessId} FOR UPDATE")
            .AsNoTracking()
            .SingleAsync(cancellationToken);

    public static Task SaveRevisionAsync(AppDbContext db, Business business, CancellationToken cancellationToken) =>
        db.Set<Business>().Where(entity => entity.Id == business.Id).ExecuteUpdateAsync(
            set => set
                .SetProperty(entity => entity.Revision, business.Revision)
                .SetProperty(entity => entity.CatalogRevision, business.CatalogRevision),
            cancellationToken);
}
