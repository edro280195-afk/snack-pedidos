using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Catalog;

public sealed class Product : BusinessEntity
{
    public Guid CategoryId { get; set; }
    public required string Name { get; set; }
    public decimal BasePrice { get; set; }

    /// <summary>Lo que cuesta hacerlo, para saber cuánto deja. Vacío si no lo han puesto. Solo se ve en Administración.</summary>
    public decimal? Cost { get; set; }

    public Guid? PhotoId { get; set; }
    public bool Available { get; set; } = true;
    public bool Active { get; set; } = true;
    public int SortOrder { get; set; }
}
