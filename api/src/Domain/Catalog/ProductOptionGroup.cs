using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Catalog;

public sealed class ProductOptionGroup : BusinessEntity
{
    public Guid ProductId { get; set; }
    public Guid OptionGroupId { get; set; }
    public int SortOrder { get; set; }
}
