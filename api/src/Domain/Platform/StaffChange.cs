using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

public enum StaffChangeKind
{
    Added,
    Role,
    SalesDayOn,
    SalesDayOff,
    AccessOn,
    AccessOff,
}

/// <summary>Quién le dio o le quitó un permiso a alguien. No se cambia ni se borra.</summary>
public sealed class StaffChange : BusinessEntity
{
    public Guid StaffMemberId { get; set; }

    /// <summary>El dueño que lo hizo.</summary>
    public Guid ChangedById { get; set; }

    public StaffChangeKind Kind { get; set; }

    /// <summary>Solo cuando cambia de puesto.</summary>
    public StaffRole? OldRole { get; set; }

    /// <summary>El puesto con el que empezó o al que pasó.</summary>
    public StaffRole? NewRole { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
