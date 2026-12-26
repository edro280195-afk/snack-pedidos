using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

public sealed class UserSession : BusinessEntity
{
    /// <summary>Vacío cuando la persona entró con PIN.</summary>
    public Guid? UserId { get; set; }

    public Guid StaffMemberId { get; set; }

    /// <summary>Equipo vinculado donde se inició. La sesión no sirve fuera de él.</summary>
    public Guid? DeviceId { get; set; }

    public SignInMethod Method { get; set; }
    public required string TokenHash { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
}
