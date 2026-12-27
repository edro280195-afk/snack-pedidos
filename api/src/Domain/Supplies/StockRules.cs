using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Domain.Supplies;

/// <summary>Qué pasó con los insumos de un producto pedido.</summary>
public enum ItemStock
{
    /// <summary>Todavía no se prepara, o se desmarcó.</summary>
    Untouched,
    Used,

    /// <summary>Se preparó y ya nadie lo quiso.</summary>
    Wasted,
}

/// <param name="SupplyId">El que se acaba primero.</param>
public sealed record Servings(int Count, Guid SupplyId);

/// <summary>
/// Las cuentas de la sección 7. Son aproximadas a propósito: sirven para avisar a tiempo, y siempre es una persona quien
/// confirma.
/// </summary>
public static class StockRules
{
    /// <summary>Cocina gasta al marcar hecho. Si después se quita, ya se gastó: cuenta como merma.</summary>
    public static ItemStock StockOf(OrderStatus status, DateTimeOffset? doneAt, DateTimeOffset? cancelledAt) =>
        doneAt is null ? ItemStock.Untouched
        : status == OrderStatus.Cancelled || cancelledAt is not null ? ItemStock.Wasted
        : ItemStock.Used;

    public static StockAlertLevel? LevelOf(decimal available, decimal minimum) =>
        available <= 0 ? StockAlertLevel.Out
        : available <= minimum ? StockAlertLevel.Low
        : null;

    /// <summary>
    /// Un aviso contestado no vuelve a molestar ese día, salvo que se termine lo que solo se estaba acabando. Al siguiente
    /// día de venta se pregunta otra vez, a menos que ya esté en la lista de compras.
    /// </summary>
    public static bool AsksAgain(StockAlert answered, StockAlertLevel level, DateTimeOffset? dayOpenedAt, bool isOnShoppingList) =>
        (answered.Level == StockAlertLevel.Low && level == StockAlertLevel.Out)
        || (!isOnShoppingList && IsFromPreviousDay(answered, dayOpenedAt));

    public static bool IsFromPreviousDay(StockAlert answered, DateTimeOffset? dayOpenedAt) => dayOpenedAt > answered.ResolvedAt;

    /// <summary>Para cuántos alcanza. Vacío si no se sabe cuánto lleva.</summary>
    public static Servings? ServingsOf(IReadOnlyDictionary<Guid, decimal> usage, Func<Guid, decimal> availableOf) =>
        usage
            .Select(line => new Servings((int)Math.Min(int.MaxValue, Math.Floor(Math.Max(0, availableOf(line.Key)) / line.Value)), line.Key))
            .MinBy(servings => servings.Count);

    /// <summary>
    /// De qué cantidad es el "último precio": lo que trae la bolsa o la caja y, si se compra suelto, una pieza, un kilo o un
    /// litro. El precio de un gramo no le dice nada a nadie.
    /// </summary>
    public static decimal PricedQuantity(SupplyUnit unit, decimal? purchaseUnitQuantity) =>
        purchaseUnitQuantity ?? (unit == SupplyUnit.Piece ? 1 : 1000);

    public static decimal PriceFor(decimal pricedQuantity, decimal paid, decimal quantity) => decimal.Round(paid / quantity * pricedQuantity, 2);
}
