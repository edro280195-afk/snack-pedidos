using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Sales;

public sealed class OrderItemOption : BusinessEntity
{
    public Guid OrderItemId { get; set; }
    public Guid OptionItemId { get; set; }
    public int SortOrder { get; set; }
    public required string Name { get; set; }
    public OptionGroupKind Kind { get; set; }
    public decimal PriceDelta { get; set; }
}
