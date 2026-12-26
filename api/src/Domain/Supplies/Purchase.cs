using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

public sealed class Purchase : BusinessEntity
{
    public Guid? SupplierId { get; set; }
    public decimal Total { get; set; }
    public bool PaidFromDrawer { get; set; }
    public Guid? CashMovementId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
