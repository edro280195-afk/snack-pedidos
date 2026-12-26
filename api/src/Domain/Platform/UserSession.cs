using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

public sealed class UserSession : BusinessEntity
{
    /// <summary>Vacío cuando la persona entró con PIN y no tiene usuario.</summary>
    public Guid? UserId { get; set; }

    public Guid StaffMemberId { get; set; }
    public required string TokenHash { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
}
