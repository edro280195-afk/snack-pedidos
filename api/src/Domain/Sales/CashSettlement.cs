using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Sales;

/// <summary>
/// En qué terminó el dinero que salió para comprar. La salida nunca se cambia: esto dice qué se compró con ella, quién lo
/// anotó y si algo regresó a la caja. No se cambia: si la compra se anota desde Administración y sobró dinero, el sobrante
/// se recibe después en la caja y es otro renglón.
/// </summary>
public sealed class CashSettlement : BusinessEntity
{
    /// <summary>La salida de la que se rinden cuentas.</summary>
    public Guid CashMovementId { get; set; }

    /// <summary>Vacío si solo fue un pago o si no se compró nada.</summary>
    public Guid? PurchaseId { get; set; }

    /// <summary>Lo que sobró y regresó a la caja, o lo que faltó y salió de ella.</summary>
    public Guid? AdjustmentId { get; set; }

    /// <summary>Ya se sabe qué se compró, pero lo que sobró todavía no llega a la caja.</summary>
    public bool AwaitsReturn { get; set; }

    public Guid StaffMemberId { get; set; }

    /// <summary>Vacío si se anotó en Administración desde un equipo sin vincular: ahí no se mueve dinero.</summary>
    public Guid? DeviceId { get; set; }

    /// <summary>La persona había entrado con su PIN o contraseña en ese equipo.</summary>
    public bool SignedIn { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
