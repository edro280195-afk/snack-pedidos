using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

public sealed class StockMovement : BusinessEntity
{
    public Guid SupplyId { get; set; }
    public StockMovementKind Kind { get; set; }

    /// <summary>Positiva si suma existencias, negativa si las resta.</summary>
    public decimal Quantity { get; set; }

    public Guid? OrderItemId { get; set; }
    public Guid? PurchaseId { get; set; }
    public Guid? StaffMemberId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
