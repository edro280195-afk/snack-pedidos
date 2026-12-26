using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Sync;

/// <summary>Resultado guardado de cada comando, para aplicarlo una sola vez.</summary>
public sealed class ProcessedCommand : BusinessEntity
{
    public Guid CommandId { get; set; }

    /// <summary>Vacío cuando lo pidió un cliente desde su celular.</summary>
    public Guid? DeviceId { get; set; }

    public Guid? StaffMemberId { get; set; }
    public required string Type { get; set; }
    public DateTimeOffset OccurredAt { get; set; }

    /// <summary>Respuesta que se regresó, en JSON.</summary>
    public required string Result { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
