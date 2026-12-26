using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

/// <summary>Código que muestra una tele. No tiene negocio hasta que alguien lo aprueba.</summary>
public sealed class PairingRequest : Entity
{
    public Guid? BusinessId { get; set; }
    public required string CodeHash { get; set; }

    /// <summary>Huella del secreto que solo conoce la tele. Ver el código en pantalla no basta para recoger la credencial.</summary>
    public required string SecretHash { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? ApprovedAt { get; set; }
    public DateTimeOffset? ClaimedAt { get; set; }
    public Guid? DeviceId { get; set; }
}
