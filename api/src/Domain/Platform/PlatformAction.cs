using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

public enum PlatformActionKind
{
    Created,
    Paid,
    Suspended,
    Resumed,
    OwnerReset,
}

/// <summary>Lo que nosotros le hicimos a un negocio. No se cambia ni se borra.</summary>
public sealed class PlatformAction : BusinessEntity
{
    public PlatformActionKind Kind { get; set; }

    /// <summary>Usuario de la plataforma, o la consola de administración.</summary>
    public required string Actor { get; set; }

    /// <summary>El motivo de una pausa o el dueño que recibió un enlace.</summary>
    public string? Detail { get; set; }

    public decimal? Amount { get; set; }

    /// <summary>Último día que cubre un pago.</summary>
    public DateOnly? CoveredUntil { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
