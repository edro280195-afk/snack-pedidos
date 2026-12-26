using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

/// <summary>Persona que trabaja en un negocio. El usuario y el PIN son opcionales.</summary>
public sealed class StaffMember : BusinessEntity
{
    public Guid? UserId { get; set; }
    public required string Name { get; set; }
    public string? PhotoKey { get; set; }
    public string? Color { get; set; }
    public StaffRole Role { get; set; }
    public string? PinHash { get; set; }
    public bool Active { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; }
}
