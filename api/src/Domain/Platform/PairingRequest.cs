using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

/// <summary>Código que muestra una tele. No tiene negocio hasta que alguien lo aprueba.</summary>
public sealed class PairingRequest : Entity
{
    public Guid? BusinessId { get; set; }
    public required string CodeHash { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? ApprovedAt { get; set; }
    public Guid? DeviceId { get; set; }
    public int Attempts { get; set; }
}
