namespace SnackPedidos.Domain.Catalog;

public static class MenuRules
{
    /// <summary>Precio de una unidad con sus opciones. Un descuento nunca la deja en negativo.</summary>
    public static decimal UnitPrice(decimal basePrice, IEnumerable<decimal> optionDeltas) =>
        Math.Max(0, basePrice + optionDeltas.Sum());
}
