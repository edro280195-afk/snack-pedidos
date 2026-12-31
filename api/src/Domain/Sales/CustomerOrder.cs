using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Sales;

public sealed class CustomerOrder : BusinessEntity
{
    public Guid SalesDayId { get; set; }
    public int Folio { get; set; }

    /// <summary>La del mostrador que lo tomó sin internet, si había más de uno. Se dice junto al número.</summary>
    public string? FolioLetter { get; set; }

    public string? CustomerName { get; set; }
    public OrderStatus Status { get; set; }

    /// <summary>Quién lo armó: el mostrador, o el cliente desde la app.</summary>
    public ItemSource Source { get; set; }

    /// <summary>A qué hora se le dijo al cliente que estaría. Solo en los de la app.</summary>
    public DateTimeOffset? PromisedAt { get; set; }
    public required string PublicToken { get; set; }

    /// <summary>Productos que cuentan menos lo pagado. Lo calcula <see cref="OrderTicket"/> en cada cambio.</summary>
    public decimal Balance { get; set; }

    public long Revision { get; set; }
    public Guid CreatedBy { get; set; }
    public string? CancelReason { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? FirstDoneAt { get; set; }
    public DateTimeOffset? ReadyAt { get; set; }
    public DateTimeOffset? DeliveredAt { get; set; }
    public DateTimeOffset? CancelledAt { get; set; }
    public bool IsPractice { get; set; }
}
