namespace SnackPedidos.Domain.Supplies;

/// <summary>
/// En qué se lleva la cuenta. Siempre es la medida chica, para que una receta de 30 gramos no se escriba "0.030 kilos";
/// las pantallas muestran y dejan contar en kilos, litros o en la unidad en que se compra.
/// </summary>
public enum SupplyUnit
{
    Piece,
    Gram,
    Milliliter,
}
