using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

public sealed class PasswordReset : Entity
{
    public Guid UserId { get; set; }
    public required string TokenHash { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? UsedAt { get; set; }
}
