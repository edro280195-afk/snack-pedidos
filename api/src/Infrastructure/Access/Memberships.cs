using Microsoft.EntityFrameworkCore;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Infrastructure.Access;

public sealed record Membership(Guid BusinessId, string BusinessName, Guid StaffMemberId);

/// <summary>
/// Negocios donde trabaja un usuario. Es la única consulta que cruza negocios: pasa por una función de la base
/// que solo regresa los del usuario indicado.
/// </summary>
public sealed class Memberships(BusinessDatabase database)
{
    public async Task<List<Membership>> OfUserAsync(Guid userId, CancellationToken cancellationToken)
    {
        await using var db = database.Open(null);
        return await db.InTransactionAsync(
            token => db.Database
                .SqlQuery<Membership>($"SELECT business_id, business_name, staff_member_id FROM user_memberships({userId})")
                .ToListAsync(token),
            cancellationToken);
    }
}
