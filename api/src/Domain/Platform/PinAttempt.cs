using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

/// <summary>Fallas de PIN de una persona en un equipo. Se guarda en la base para que reiniciar la API no las borre.</summary>
public sealed class PinAttempt : BusinessEntity
{
    public Guid DeviceId { get; set; }
    public Guid StaffMemberId { get; set; }
    public int FailedAttempts { get; set; }
    public DateTimeOffset? LockedUntil { get; set; }
}
