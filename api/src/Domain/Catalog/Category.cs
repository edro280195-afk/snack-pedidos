using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Catalog;

public sealed class Category : BusinessEntity
{
    public required string Name { get; set; }

    /// <summary>Dibujo que se usa cuando un producto no tiene foto.</summary>
    public required string ArtKey { get; set; }

    public int SortOrder { get; set; }
    public bool Active { get; set; } = true;
}
