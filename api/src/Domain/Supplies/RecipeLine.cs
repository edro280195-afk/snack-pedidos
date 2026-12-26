using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

/// <summary>Cuánto usa, aproximadamente, un producto o una opción. Exactamente uno de los dos.</summary>
public sealed class RecipeLine : BusinessEntity
{
    public Guid? ProductId { get; set; }
    public Guid? OptionItemId { get; set; }
    public Guid SupplyId { get; set; }
    public decimal Quantity { get; set; }
}
