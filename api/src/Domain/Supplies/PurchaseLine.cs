using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

public sealed class PurchaseLine : BusinessEntity
{
    public Guid PurchaseId { get; set; }
    public Guid SupplyId { get; set; }
    public decimal Quantity { get; set; }
    public decimal Price { get; set; }
}
