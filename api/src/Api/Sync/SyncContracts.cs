using SnackPedidos.Api.Schedules;
using SnackPedidos.Api.Supplies;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;

namespace SnackPedidos.Api.Sync;

/// <param name="KitchenSeenAt">Última señal de una pantalla de cocina. Vacío si no hay ninguna vinculada.</param>
/// <param name="OtherCounters">Solo para un mostrador: los demás. Si no hay, puede hacer el corte sin internet.</param>
public sealed record PingResponse(
    DateTimeOffset ServerTime, long Revision, DateTimeOffset? KitchenSeenAt, IReadOnlyList<CounterSignal> OtherCounters);

/// <param name="SeenAt">Su última señal. Si lleva rato, puede tener ventas sin enviar.</param>
public sealed record CounterSignal(Guid Id, string Name, DateTimeOffset SeenAt);

/// <summary>Un rato sin internet que ya terminó. El identificador lo pone la tableta, para poder repetirlo sin duplicarlo.</summary>
public sealed record ConnectivityReport(Guid Id, DateTimeOffset WentOfflineAt, DateTimeOffset CameBackAt, int PendingCommands);

public sealed record ConnectivityRequest(IReadOnlyList<ConnectivityReport> Events);

public sealed record LivePass(string Token);

/// <summary>
/// Lo que un equipo necesita para trabajar. "snapshot" lo manda completo; "changes" manda solo los pedidos que cambiaron
/// y el menú si cambió. Lo que ese equipo no debe ver llega vacío.
/// </summary>
/// <param name="StockAlerts">Los insumos que se están acabando y nadie ha contestado. Siempre van todos.</param>
/// <param name="Suppliers">A quién se le puede pagar. Vacío fuera del mostrador, igual que lo que falta anotar.</param>
/// <param name="Pickups">Lo que mandaron desde la app y falta contestar. Siempre van todos, y solo al mostrador.</param>
/// <param name="PendingPurchases">Dinero que salió para comprar y nadie ha dicho en qué se gastó, aunque sea de otro día.</param>
public sealed record DeviceState(
    DateTimeOffset ServerTime,
    long Revision,
    BusinessView Business,
    IReadOnlyList<PersonView> People,
    CatalogView? Catalog,
    DayView? Day,
    ClosedDayView? LastDay,
    IReadOnlyList<OrderView> Orders,
    IReadOnlyList<StockAlertView> StockAlerts,
    IReadOnlyList<SupplierView> Suppliers,
    IReadOnlyList<PendingPurchaseView> PendingPurchases,
    IReadOnlyList<PickupView> Pickups);

/// <param name="Phone">Para confirmarlo antes de prepararlo.</param>
/// <param name="Collected">Cuántos ha recogido ya en esta tienda con ese teléfono. En cero, conviene llamarle.</param>
/// <param name="ExpiresAt">Si nadie lo contesta antes, se cancela solo.</param>
public sealed record PickupView(
    Guid Id,
    string? CustomerName,
    string? Phone,
    int Collected,
    decimal Total,
    DateTimeOffset CreatedAt,
    DateTimeOffset ExpiresAt,
    string PublicToken,
    IReadOnlyList<PickupItemView> Items);

public sealed record PickupItemView(
    Guid Id, Guid ProductId, Guid CategoryId, string ProductName, Guid? PhotoId, decimal UnitPrice, IReadOnlyList<ItemOptionView> Options);

/// <param name="PhotosUrl">Carpeta de sus fotos. Cada una es "(carpeta)/(photoId)-320.webp", también en 160 y 640.</param>
public sealed record BusinessView(
    string Name,
    string Slug,
    string Timezone,
    int LateMinutes,
    bool ShowNamesOnTv,
    bool AllowCustomerAddons,
    bool PinEnabled,
    PlanStatus PlanStatus,
    string PhotosUrl);

/// <param name="CheckedInAt">Hora de entrada, si no ha marcado su salida.</param>
/// <param name="AccessStamp">Cambia con su PIN o su contraseña. Vacío si no tiene ninguno.</param>
public sealed record PersonView(
    Guid Id,
    string Name,
    string? Color,
    StaffRole Role,
    bool HasPin,
    IReadOnlyList<Permission> Permissions,
    DateTimeOffset? CheckedInAt,
    string? AccessStamp);

public sealed record CatalogView(
    IReadOnlyList<CategoryView> Categories, IReadOnlyList<ProductView> Products, IReadOnlyList<OptionGroupView> OptionGroups);

public sealed record CategoryView(Guid Id, string Name, string ArtKey);

/// <param name="PhotoColor">Color para mostrar mientras carga la foto.</param>
public sealed record ProductView(
    Guid Id, Guid CategoryId, string Name, decimal BasePrice, Guid? PhotoId, string? PhotoColor, bool Available, IReadOnlyList<Guid> OptionGroupIds);

public sealed record OptionGroupView(
    Guid Id, string Name, OptionGroupKind Kind, int MinSelect, int MaxSelect, IReadOnlyList<OptionView> Options);

public sealed record OptionView(Guid Id, string Name, decimal PriceDelta, bool IsDefault);

/// <param name="OpeningCash">Vacío fuera del mostrador, igual que los movimientos.</param>
public sealed record DayView(
    Guid Id,
    DateOnly LabelDate,
    int Sequence,
    DateTimeOffset OpenedAt,
    Guid OpenedBy,
    bool IsPractice,
    decimal? OpeningCash,
    IReadOnlyList<CashMovementView>? Movements);

public sealed record CashMovementView(
    Guid Id, CashMovementKind Kind, string Reason, decimal Amount, Guid StaffMemberId, DateTimeOffset CreatedAt);

public sealed record SupplierView(Guid Id, string Name, SupplierKind Kind);

/// <param name="Left">Lo que falta explicar o, si ya se anotó la compra, lo que falta regresar.</param>
/// <param name="IsBought">Ya se sabe qué se compró: solo falta recibir lo que sobró.</param>
public sealed record PendingPurchaseView(
    Guid MovementId, Guid? SupplierId, string Reason, decimal Left, bool IsBought, Guid StaffMemberId, DateTimeOffset CreatedAt);

/// <param name="Totals">Solo para quien puede ver la diferencia del corte.</param>
public sealed record ClosedDayView(
    Guid Id, DateOnly LabelDate, int Sequence, DateTimeOffset ClosedAt, decimal LeftForNext, ClosedDayTotals? Totals);

public sealed record ClosedDayTotals(
    decimal ExpectedCash,
    decimal CountedCash,
    decimal ExpectedCard,
    decimal CountedCard,
    decimal ExpectedTransfer,
    decimal CountedTransfer,
    string? DifferenceReason);

/// <param name="Source">Quién lo armó. En los de la app el cliente pasa a recoger y se le dijo una hora.</param>
/// <param name="Phone">El de quien lo pidió desde la app, hasta el corte. Solo en el mostrador.</param>
/// <param name="NoticeFailed">El cliente pidió que le avisaran y no se pudo: hay que llamarlo.</param>
public sealed record OrderView(
    Guid Id,
    Guid SalesDayId,
    int Folio,
    string? FolioLetter,
    string? CustomerName,
    OrderStatus Status,
    string? PublicToken,
    long Revision,
    bool IsPractice,
    Guid CreatedBy,
    DateTimeOffset CreatedAt,
    ItemSource Source,
    DateTimeOffset? PromisedAt,
    string? Phone,
    DateTimeOffset? FirstDoneAt,
    DateTimeOffset? ReadyAt,
    DateTimeOffset? DeliveredAt,
    DateTimeOffset? CancelledAt,
    string? CancelReason,
    IReadOnlyList<OrderItemView> Items,
    decimal? Total,
    decimal? Balance,
    IReadOnlyList<PaymentView>? Payments,
    bool NoticeFailed);

public sealed record OrderItemView(
    Guid Id,
    Guid ProductId,
    Guid CategoryId,
    string ProductName,
    Guid? PhotoId,
    decimal UnitPrice,
    ItemSource Source,
    bool AddedLater,
    RequestState RequestState,
    string? RejectReason,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ChangedAt,
    string? PreviousSummary,
    DateTimeOffset? DoneAt,
    DateTimeOffset? DoneChangedAt,
    DateTimeOffset? CancelledAt,
    string? CancelReason,
    DateTimeOffset? CancelSeenAt,
    IReadOnlyList<ItemOptionView> Options);

public sealed record ItemOptionView(Guid OptionItemId, string Name, OptionGroupKind Kind, decimal PriceDelta);

public sealed record PaymentView(
    Guid Id,
    Guid SalesDayId,
    PaymentKind Kind,
    PaymentMethod Method,
    decimal Amount,
    decimal? Tendered,
    decimal? ChangeGiven,
    DateTimeOffset? VerifiedAt,
    DateTimeOffset? VoidedAt,
    Guid StaffMemberId,
    DateTimeOffset CreatedAt);

/// <summary>La tele está a la vista de todos: solo número, nombre y estado de lo que sigue pendiente.</summary>
public sealed record TvState(DateTimeOffset ServerTime, long Revision, TvBusiness Business, IReadOnlyList<TvOrder> Orders);

/// <param name="Opening">El horario que corre o el que sigue. Vacío si no ha puesto su horario.</param>
public sealed record TvBusiness(string Name, string? LogoUrl, string Timezone, OpeningView? Opening);

public sealed record TvOrder(
    Guid Id,
    int Folio,
    string? FolioLetter,
    string? CustomerName,
    OrderStatus Status,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ReadyAt);
