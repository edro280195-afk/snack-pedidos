using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Catalog;

/// <summary>Tamaños, toppings y "quitar" son lo mismo: un grupo con mínimo y máximo.</summary>
public sealed class OptionGroup : BusinessEntity
{
    public required string Name { get; set; }
    public int MinSelect { get; set; }
    public int MaxSelect { get; set; } = 1;
    public OptionGroupKind Kind { get; set; }
    public bool Active { get; set; } = true;
}
