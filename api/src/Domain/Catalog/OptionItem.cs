using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Catalog;

public sealed class OptionItem : BusinessEntity
{
    public Guid OptionGroupId { get; set; }
    public required string Name { get; set; }
    public decimal PriceDelta { get; set; }
    public bool IsDefault { get; set; }
    public int SortOrder { get; set; }
    public bool Active { get; set; } = true;
}
