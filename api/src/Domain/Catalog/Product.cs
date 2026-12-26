using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Catalog;

public sealed class Product : BusinessEntity
{
    public Guid CategoryId { get; set; }
    public required string Name { get; set; }
    public decimal BasePrice { get; set; }
    public Guid? PhotoId { get; set; }
    public bool Available { get; set; } = true;
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
}
