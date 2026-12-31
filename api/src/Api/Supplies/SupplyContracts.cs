using SnackPedidos.Domain.Supplies;

namespace SnackPedidos.Api.Supplies;

/// <summary>Todo lo de insumos en una lectura. Las cantidades siempre van en piezas, gramos o mililitros.</summary>
public sealed record AdminSupplies(
    IReadOnlyList<AdminSupply> Supplies,
    IReadOnlyList<Recipe> ProductRecipes,
    IReadOnlyList<Recipe> OptionRecipes,
    IReadOnlyList<ProductServings> Servings,
    IReadOnlyList<StockAlertView> Alerts,
    IReadOnlyList<AdminSupplier> Suppliers,
    IReadOnlyList<ShoppingItemView> ShoppingList,
    IReadOnlyList<AdminPendingPurchase> PendingPurchases);

/// <param name="Estimated">Lo que debería haber en el estante.</param>
/// <param name="Reserved">De eso, lo que necesitan los pedidos que faltan de preparar.</param>
public sealed record AdminSupply(
    Guid Id,
    string Name,
    SupplyUnit Unit,
    string? PurchaseUnitName,
    decimal? PurchaseUnitQuantity,
    decimal MinStock,
    decimal Estimated,
    decimal Reserved,
    StockAlertLevel? Level,
    DateTimeOffset? LastCountedAt,
    bool Active);

/// <param name="OwnerId">El producto o la opción.</param>
public sealed record Recipe(Guid OwnerId, IReadOnlyList<RecipeAmount> Lines);

public sealed record RecipeAmount(Guid SupplyId, decimal Quantity);

/// <summary>Para cuántos alcanza, contando las opciones que van marcadas al abrirlo.</summary>
/// <param name="SupplyId">El insumo que se acaba primero.</param>
public sealed record ProductServings(Guid ProductId, int Count, Guid SupplyId);

/// <param name="ProductIds">Los que lo llevan y siguen a la venta, solo si ya se terminó.</param>
public sealed record StockAlertView(
    Guid Id,
    Guid SupplyId,
    string Name,
    SupplyUnit Unit,
    string? PurchaseUnitName,
    decimal? PurchaseUnitQuantity,
    StockAlertLevel Level,
    decimal Estimated,
    decimal Reserved,
    IReadOnlyList<Guid> ProductIds);

public sealed record AdminSupplier(
    Guid Id,
    string Name,
    SupplierKind Kind,
    string? Address,
    decimal? Latitude,
    decimal? Longitude,
    string? Note,
    string? ContactName,
    string? Phone,
    IReadOnlyList<int> VisitDays,
    bool Active,
    IReadOnlyList<SuppliedItem> Supplies);

/// <param name="LastPrice">De la unidad en que se compra. Si se compra suelto, de una pieza, un kilo o un litro.</param>
public sealed record SuppliedItem(Guid SupplyId, decimal? LastPrice);

public sealed record ShoppingItemView(Guid SupplyId, Guid? SupplierId, decimal? Quantity);

/// <summary>Dinero que salió de la caja para comprar y del que faltan cuentas.</summary>
/// <param name="Left">Lo que falta explicar o, si ya se anotó la compra, lo que falta regresar a la caja.</param>
public sealed record AdminPendingPurchase(
    Guid MovementId, Guid? SupplierId, string Reason, decimal Left, bool IsBought, string Person, DateTimeOffset CreatedAt);

/// <summary>Qué se compró con dinero que ya había salido de la caja. Sin compra, solo fue un pago.</summary>
public sealed record SettlePurchaseRequest(PurchaseRequest? Purchase = null);

/// <summary>Lo que ha pasado con un insumo desde que alguien lo contó.</summary>
public sealed record SupplyHistory(decimal Used, decimal Wasted, decimal Bought, IReadOnlyList<SupplyHistoryEntry> Entries);

/// <param name="Quantity">En una compra, lo que entró. En un conteo, la diferencia contra lo que se esperaba.</param>
/// <param name="IsFirst">Con lo que se empezó: no se esperaba nada todavía.</param>
public sealed record SupplyHistoryEntry(
    Guid Id, StockMovementKind Kind, bool IsFirst, decimal Quantity, DateTimeOffset At, string? Person, string? Supplier);

/// <summary>Lo que necesita una tableta para contar y, quien mueve dinero, para registrar una compra.</summary>
public sealed record SupplyShelf(
    IReadOnlyList<ShelfSupply> Supplies, IReadOnlyList<ShelfSupplier> Suppliers, IReadOnlyList<ShoppingItemView> ShoppingList);

public sealed record ShelfSupply(
    Guid Id, string Name, SupplyUnit Unit, string? PurchaseUnitName, decimal? PurchaseUnitQuantity, decimal Estimated);

public sealed record ShelfSupplier(Guid Id, string Name, IReadOnlyList<SuppliedItem> Supplies);

/// <param name="Stock">Cuánto hay hoy. Solo se manda al crearlo; después se cuenta.</param>
public sealed record SaveSupplyRequest(
    string Name,
    SupplyUnit Unit,
    decimal MinStock,
    string? PurchaseUnitName = null,
    decimal? PurchaseUnitQuantity = null,
    decimal? Stock = null,
    bool Active = true);

public sealed record SaveRecipeRequest(IReadOnlyList<RecipeAmount> Lines);

public sealed record CountRequest(decimal Quantity);

/// <summary>Cómo quedó después de contar. Si sigue siendo poco, la pantalla ofrece agregarlo a la lista.</summary>
public sealed record CountResponse(StockAlertLevel? Level, Guid? AlertId, bool OnShoppingList);

/// <summary>Lo que se contesta sin contar. Contar también contesta el aviso.</summary>
public enum StockAnswer
{
    /// <summary>"Sí, comprar": se agrega a la lista de compras.</summary>
    Buy,

    /// <summary>"Después": no molesta hasta el siguiente día de venta.</summary>
    Later,
}

public sealed record ResolveAlertRequest(StockAnswer Answer);

/// <param name="VisitDays">Días que viene o, si es una tienda, días que se acostumbra ir.</param>
/// <param name="SupplyIds">Lo que vende.</param>
public sealed record SaveSupplierRequest(
    string Name,
    IReadOnlyList<int> VisitDays,
    IReadOnlyList<Guid> SupplyIds,
    string? ContactName = null,
    string? Phone = null,
    bool Active = true,
    SupplierKind Kind = SupplierKind.Visits,
    string? Address = null,
    string? Note = null,
    decimal? Latitude = null,
    decimal? Longitude = null);

public sealed record ShoppingRequest(decimal? Quantity = null, Guid? SupplierId = null);

/// <param name="PurchaseId">Lo pone la app: repetir el envío no registra la compra dos veces.</param>
public sealed record PurchaseRequest(Guid PurchaseId, IReadOnlyList<PurchaseLineRequest> Lines, Guid? SupplierId = null)
{
    internal decimal Total => Lines.Sum(line => line.Price);
}

/// <param name="Price">Lo que se pagó por todo el renglón.</param>
public sealed record PurchaseLineRequest(Guid SupplyId, decimal Quantity, decimal Price);

public sealed record PurchasePage(IReadOnlyList<PurchaseView> Purchases, bool HasMore);

/// <param name="Difference">
/// Lo que se sacó de la caja menos lo que costó, si no quedó ajustado: en positivo, lo que no regresó; en negativo, lo que
/// se pagó aparte.
/// </param>
/// <param name="AwaitsReturn">Eso que sobró todavía se espera en la caja.</param>
public sealed record PurchaseView(
    Guid Id,
    DateTimeOffset At,
    string? Supplier,
    string Person,
    decimal Total,
    bool PaidFromDrawer,
    decimal Difference,
    bool AwaitsReturn,
    IReadOnlyList<PurchaseLineView> Lines);

public sealed record PurchaseLineView(Guid SupplyId, decimal Quantity, decimal Price);

public enum SupplierPaymentKind
{
    /// <summary>Una compra pagada con la caja.</summary>
    Purchase,

    /// <summary>Una compra pagada con otro dinero.</summary>
    PurchaseAside,

    /// <summary>Solo se le pagó: no llegó nada que contar.</summary>
    Payment,

    /// <summary>Se le pagó y falta anotar qué llegó.</summary>
    Pending,
}

/// <param name="Person">Quien sacó el dinero o, si se pagó aparte, quien registró la compra.</param>
public sealed record SupplierPayment(Guid Id, DateTimeOffset At, string Person, decimal Amount, SupplierPaymentKind Kind);

/// <param name="LastMonth">Lo que se le ha pagado en los últimos 30 días.</param>
public sealed record SupplierPayments(decimal LastMonth, IReadOnlyList<SupplierPayment> Payments, bool HasMore);
