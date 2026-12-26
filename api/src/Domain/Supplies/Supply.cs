using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

public sealed class Supply : BusinessEntity
{
    public required string Name { get; set; }
    public SupplyUnit Unit { get; set; }

    /// <summary>Cómo se compra, por ejemplo "bolsa".</summary>
    public string? PurchaseUnitName { get; set; }

    /// <summary>Cuánto trae la unidad de compra, medido en <see cref="Unit"/>.</summary>
    public decimal? PurchaseUnitQuantity { get; set; }

    public decimal EstimatedStock { get; set; }
    public decimal MinStock { get; set; }
    public DateTimeOffset? LastCountedAt { get; set; }
    public bool Active { get; set; } = true;
}
