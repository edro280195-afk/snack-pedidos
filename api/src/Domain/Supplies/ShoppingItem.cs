using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

public sealed class ShoppingItem : BusinessEntity
{
    public Guid SupplyId { get; set; }
    public Guid? SupplierId { get; set; }
    public decimal? Quantity { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? DoneAt { get; set; }
}
