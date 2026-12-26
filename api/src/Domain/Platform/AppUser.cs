using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

/// <summary>Usuario de la plataforma. Puede pertenecer a varios negocios.</summary>
public sealed class AppUser : Entity
{
    public required string Username { get; set; }
    public required string PasswordHash { get; set; }
    public bool MustChangePassword { get; set; }

    /// <summary>Las sesiones creadas antes de esta fecha ya no sirven.</summary>
    public DateTimeOffset PasswordChangedAt { get; set; }

    public bool IsPlatformAdmin { get; set; }
    public int FailedAttempts { get; set; }
    public DateTimeOffset? LockedUntil { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
