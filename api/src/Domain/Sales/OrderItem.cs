using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Sales;

/// <summary>Una unidad de producto. Dos elotes son dos renglones, para marcarlos por separado.</summary>
public sealed class OrderItem : BusinessEntity
{
    public Guid OrderId { get; set; }
    public int SortOrder { get; set; }
    public Guid ProductId { get; set; }
    public Guid CategoryId { get; set; }
    public required string ProductName { get; set; }
    public Guid? PhotoId { get; set; }

    /// <summary>Precio con opciones incluidas, copiado al pedir. No cambia con el menú.</summary>
    public decimal UnitPrice { get; set; }

    /// <summary>
    /// Lo que costaba en el menú al registrarlo, solo si se cobró otro precio: la tableta pudo venderlo sin internet antes
    /// de enterarse del cambio. Se acepta, porque la venta ya ocurrió, y se ve en el corte.
    /// </summary>
    public decimal? MenuPrice { get; set; }

    public ItemSource Source { get; set; }
    public bool AddedLater { get; set; }
    public DateTimeOffset? ChangedAt { get; set; }
    public string? PreviousSummary { get; set; }
    public RequestState RequestState { get; set; }
    public string? RejectReason { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? DoneAt { get; set; }
    public DateTimeOffset? DoneChangedAt { get; set; }
    public DateTimeOffset? CancelledAt { get; set; }
    public string? CancelReason { get; set; }
    public DateTimeOffset? CancelSeenAt { get; set; }
}
