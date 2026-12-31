namespace SnackPedidos.Domain.Sales;

/// <summary>
/// Todos los motivos de rechazo. La tableta usa los mismos sin internet: rules/rejections.json los compara.
/// </summary>
public static class Rejections
{
    public static readonly Rejection InvalidPayload = new("invalid_payload", "No se entendió el cambio. Actualiza la app");
    public static readonly Rejection UnknownCommand = new("unknown_command", "Esta versión no conoce ese cambio. Actualiza la app");
    public static readonly Rejection CouldNotSave = new("could_not_save", "No se pudo guardar. Vuelve a hacerlo");
    public static readonly Rejection NotAllowed = new("not_allowed", "No tienes permiso");
    public static readonly Rejection WrongDevice = new("wrong_device", "Eso se hace desde otra pantalla");
    public static readonly Rejection PersonNotFound = new("person_not_found", "Esa persona ya no tiene acceso");
    public static readonly Rejection SignInRequired = new("sign_in_required", "Entra con tu PIN en esta tableta");
    public static readonly Rejection ReasonMissing = new("reason_missing", "Falta el motivo");
    public static readonly Rejection AmountInvalid = new("amount_invalid", "Revisa la cantidad");

    public static readonly Rejection DayAlreadyOpen = new("day_already_open", "Ya hay un día abierto");
    public static readonly Rejection DayNotOpen = new("day_not_open", "Primero abre la caja");
    public static readonly Rejection DayClosed = new("day_closed", "Ese día ya se cerró");
    public static readonly Rejection PlanSuspended = new("plan_suspended", "Tu plan está en pausa. Renuévalo para abrir un día nuevo");
    public static readonly Rejection CountMismatch = new("count_mismatch", "El conteo no coincide con el total");
    public static readonly Rejection OrdersOpen = new("orders_open", "Hay pedidos sin entregar");
    public static readonly Rejection BalancesPending = new("balances_pending", "Hay dinero por cobrar o devolver");
    public static readonly Rejection TransfersPending = new("transfers_pending", "Hay transferencias por revisar");
    public static readonly Rejection DifferenceReasonMissing = new("difference_reason_missing", "Falta el motivo de la diferencia");
    public static readonly Rejection NotEnoughCash = new("not_enough_cash", "En la caja no hay tanto dinero");
    public static readonly Rejection LeftMoreThanCounted = new("left_more_than_counted", "No puedes dejar más de lo que contaste");
    public static readonly Rejection PurchaseNotPending = new("purchase_not_pending", "Esa compra ya se anotó");

    public static readonly Rejection OrderNotFound = new("order_not_found", "No encontramos ese pedido");
    public static readonly Rejection OrderAlreadyExists = new("order_already_exists", "Ese pedido ya estaba registrado");
    public static readonly Rejection OrderEmpty = new("order_empty", "Agrega al menos un producto");
    public static readonly Rejection OrderDelivered = new("order_delivered", "El pedido ya se entregó");
    public static readonly Rejection OrderCancelled = new("order_cancelled", "El pedido está cancelado");
    public static readonly Rejection OrderNotReady = new("order_not_ready", "Todavía falta preparar algo");
    public static readonly Rejection BalanceDue = new("balance_due", "Falta cobrar");
    public static readonly Rejection CreditDue = new("credit_due", "Falta devolver dinero");
    public static readonly Rejection NothingToUndo = new("nothing_to_undo", "No hay nada que deshacer");
    public static readonly Rejection UndoExpired = new("undo_expired", "Ya pasó el minuto para deshacer");
    public static readonly Rejection AlreadyRefunded = new("already_refunded", "Ya se devolvió el dinero");

    public static readonly Rejection ProductNotFound = new("product_not_found", "Ese producto ya no está en el menú");
    public static readonly Rejection OptionNotFound = new("option_not_found", "Esa opción ya no está en el menú");
    public static readonly Rejection ItemNotFound = new("item_not_found", "Ese producto no está en el pedido");
    public static readonly Rejection ItemNotActive = new("item_not_active", "Ese producto ya no cuenta en el pedido");
    public static readonly Rejection ItemDone = new("item_done", "Ese producto ya está hecho");
    public static readonly Rejection ItemNotCancelled = new("item_not_cancelled", "Ese producto no está cancelado");

    public static readonly Rejection RequestPending = new("request_pending", "Primero responde lo que pidió el cliente");
    public static readonly Rejection RequestResolved = new("request_resolved", "Esa solicitud ya se respondió");
    public static readonly Rejection RequestsOff = new("requests_off", "Pide lo que falte en el mostrador");
    public static readonly Rejection RequestTooLate = new("request_too_late", "Tu pedido ya está listo. Pide lo que falte en el mostrador");
    public static readonly Rejection TooManyRequests = new("too_many_requests", "Espera a que respondan lo que ya pediste");
    public static readonly Rejection CounterAway = new("counter_away", "Pídelo en el mostrador");
    public static readonly Rejection ProductSoldOut = new("product_sold_out", "Se acaba de terminar. Elige otro");
    public static readonly Rejection OptionsInvalid = new("options_invalid", "Revisa lo que elegiste");

    public static readonly Rejection PickupsOff = new("pickups_off", "Esta tienda no recibe pedidos por la app");
    public static readonly Rejection PickupsAway = new("pickups_away", "La tienda no está recibiendo pedidos ahorita");
    public static readonly Rejection PickupBlocked = new("pickup_blocked", "Esta tienda ya no recibe tus pedidos por la app");
    public static readonly Rejection PhoneInvalid = new("phone_invalid", "Escribe tu teléfono de 10 números");
    public static readonly Rejection PickupInProgress = new("pickup_in_progress", "Ya tienes un pedido en esta tienda");
    public static readonly Rejection PickupsFull = new("pickups_full", "La tienda tiene muchos pedidos por contestar. Intenta en un rato");
    public static readonly Rejection PickupNotFound = new("pickup_not_found", "No encontramos ese pedido de la app");
    public static readonly Rejection PickupResolved = new("pickup_resolved", "Ese pedido ya se contestó");
    public static readonly Rejection PickupExpired = new("pickup_expired", "Se pasó el tiempo para contestarlo");
    public static readonly Rejection PickupCancelled = new("pickup_cancelled", "El cliente ya lo canceló");
    public static readonly Rejection PricesChanged = new("prices_changed", "Cambió un precio. Revisa tu pedido");
    public static readonly Rejection NameMissing = new("name_missing", "Escribe tu nombre");
    public static readonly Rejection TenderedShort = new("tendered_short", "Lo que recibiste no alcanza");
    public static readonly Rejection PaymentExceedsBalance = new("payment_exceeds_balance", "Es más de lo que falta por cobrar");
    public static readonly Rejection RefundExceedsCredit = new("refund_exceeds_credit", "Es más de lo que hay que devolver");
    public static readonly Rejection PaymentNotFound = new("payment_not_found", "No encontramos ese pago");
    public static readonly Rejection TransferNotPending = new("transfer_not_pending", "Esa transferencia ya se revisó");

    public static readonly Rejection SupplyNotFound = new("supply_not_found", "No encontramos ese insumo");
    public static readonly Rejection SupplierNotFound = new("supplier_not_found", "No encontramos a ese proveedor");

    public static readonly Rejection AlreadyCheckedIn = new("already_checked_in", "Ya registraste tu entrada");
    public static readonly Rejection NotCheckedIn = new("not_checked_in", "Primero registra tu entrada");
}
