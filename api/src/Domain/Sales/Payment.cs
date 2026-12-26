using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Sales;

public sealed class Payment : BusinessEntity
{
    public Guid OrderId { get; set; }
    public Guid SalesDayId { get; set; }
    public PaymentKind Kind { get; set; }
    public PaymentMethod Method { get; set; }
    public decimal Amount { get; set; }

    /// <summary>Con cuánto pagó en efectivo. A la caja solo entra <see cref="Amount"/>.</summary>
    public decimal? Tendered { get; set; }

    public decimal? ChangeGiven { get; set; }
    public DateTimeOffset? VerifiedAt { get; set; }
    public Guid StaffMemberId { get; set; }
    public Guid DeviceId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
