using System.Text.Json;
using System.Text.Json.Serialization;
using SnackPedidos.Api.Supplies;
using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Api.Commands;

public sealed record CommandBatch(IReadOnlyList<CommandEnvelope> Commands);

/// <summary>Un cambio. El negocio y el equipo no vienen aquí: salen de la credencial.</summary>
public sealed record CommandEnvelope(
    Guid CommandId, string Type, Guid StaffMemberId, DateTimeOffset OccurredAt, JsonElement Payload);

public enum CommandStatus
{
    Applied,
    Duplicate,
    Rejected,
}

/// <summary>
/// Un repetido regresa lo mismo que la primera vez; <see cref="OriginalStatus"/> dice si entonces se aplicó o se rechazó.
/// </summary>
public sealed record CommandResult(
    Guid CommandId,
    CommandStatus Status,
    CommandStatus? OriginalStatus,
    long? Revision,
    int? Folio,
    string? Code,
    string? Reason);

public sealed record CommandBatchResult(DateTimeOffset ServerTime, long Revision, IReadOnlyList<CommandResult> Results);

public sealed record CashCountLine(decimal Denomination, int Quantity, int Attempt = 1);

/// <param name="Offline">Se hizo sin internet: no se exige confirmar la entrada de la persona, y queda marcado.</param>
public sealed record DayOpenPayload(
    Guid SalesDayId, decimal OpeningCash, IReadOnlyList<CashCountLine>? Counts = null, bool Offline = false);

public sealed record DayClosePayload(
    Guid SalesDayId,
    decimal CountedCash,
    decimal CountedCard,
    decimal CountedTransfer,
    decimal LeftForNext,
    string? DifferenceReason = null,
    IReadOnlyList<CashCountLine>? Counts = null,
    bool Offline = false);

/// <param name="Purchase">Lo que se compró con ese dinero. La salida y la compra se guardan juntas o no se guarda ninguna.</param>
/// <param name="Offline">Se hizo sin internet: ese dinero ya salió, aunque aquí no alcance.</param>
/// <param name="SupplierId">A quién se le pagó, o la tienda a donde se va.</param>
/// <param name="NeedsPurchase">Falta anotar qué se compró. Se completa con "cash.settle".</param>
public sealed record CashMovePayload(
    Guid MovementId,
    CashMovementKind Kind,
    string Reason,
    decimal Amount,
    PurchaseRequest? Purchase = null,
    bool Offline = false,
    Guid? SupplierId = null,
    bool NeedsPurchase = false);

/// <summary>
/// En qué terminó el dinero que salió para comprar. Con compra, se gastó lo que costó. Sin compra ni ajuste, solo fue un
/// pago. Sin compra y con todo de regreso, no se compró nada. Si la compra ya se anotó en Administración, aquí solo se
/// recibe lo que sobró.
/// </summary>
/// <param name="MovementId">La salida que estaba pendiente.</param>
/// <param name="Adjustment">Vacío si lo que sobró no regresó, o si lo que faltó se pagó aparte.</param>
public sealed record CashSettlePayload(
    Guid MovementId, PurchaseRequest? Purchase = null, CashAdjustment? Adjustment = null, bool Offline = false);

/// <summary>La diferencia, al centavo. Entra a la caja si sobró y sale de ella si faltó.</summary>
public sealed record CashAdjustment(Guid MovementId, string Reason, decimal Amount);

public sealed record ItemPayload(Guid ItemId, Guid ProductId, IReadOnlyList<Guid> OptionIds, decimal UnitPrice);

public sealed record PaymentPayload(
    Guid PaymentId, PaymentMethod Method, decimal Amount, decimal? Tendered = null, bool Verified = false);

/// <param name="SalesDayId">
/// El día que tenía abierto la tableta. Si ese ya se cerró o se unió a otro, la venta entra al que está abierto.
/// </param>
/// <param name="FolioLetter">Letra de la tableta, si lo tomó sin internet y hay más de un mostrador.</param>
public sealed record OrderCreatePayload(
    Guid OrderId,
    Guid SalesDayId,
    int Folio,
    string PublicToken,
    IReadOnlyList<ItemPayload> Items,
    string? CustomerName = null,
    IReadOnlyList<PaymentPayload>? Payments = null,
    string? FolioLetter = null);

public sealed record OrderAddItemsPayload(
    Guid OrderId, IReadOnlyList<ItemPayload> Items, IReadOnlyList<PaymentPayload>? Payments = null);

public sealed record OrderPayload(Guid OrderId);

/// <param name="BlockCustomer">El de la app no llegó: ya no se le reciben pedidos a ese celular ni a ese teléfono.</param>
public sealed record OrderCancelPayload(Guid OrderId, string Reason, bool BlockCustomer = false);

/// <param name="OrderId">La solicitud. El pedido nace con ese mismo identificador.</param>
/// <param name="Minutes">En cuánto queda, según quien la acepta.</param>
public sealed record PickupAcceptPayload(Guid OrderId, int Folio, int Minutes, string? FolioLetter = null);

/// <param name="BlockCustomer">Era broma: ya no se le reciben pedidos a ese celular ni a ese teléfono.</param>
public sealed record PickupRejectPayload(Guid OrderId, string Reason, bool BlockCustomer = false);

public sealed record OrderItemPayload(Guid OrderId, Guid ItemId);

public sealed record ItemSetDonePayload(Guid OrderId, Guid ItemId, bool Done);

public sealed record ItemUpdatePayload(Guid OrderId, Guid ItemId, IReadOnlyList<Guid> OptionIds, decimal UnitPrice);

public sealed record ItemCancelPayload(Guid OrderId, Guid ItemId, string? Reason = null);

public sealed record RequestResolvePayload(Guid OrderId, Guid ItemId, bool Accepted, string? Reason = null);

public sealed record PaymentAddPayload(
    Guid OrderId,
    Guid PaymentId,
    PaymentKind Kind,
    PaymentMethod Method,
    decimal Amount,
    decimal? Tendered = null,
    bool Verified = false);

public sealed record PaymentVerifyPayload(Guid PaymentId, bool Received);

public sealed record ProductSetAvailablePayload(Guid ProductId, bool Available);

public enum AttendanceKind
{
    In,
    Out,
}

/// <param name="AttendanceId">El de la entrada nueva. En una salida no se usa: cierra la que esté abierta.</param>
/// <param name="Offline">La tableta revisó el PIN sin internet. Se acepta, y queda marcado.</param>
public sealed record AttendanceMarkPayload(Guid AttendanceId, AttendanceKind Kind, bool Offline = false);

/// <summary>Un contenido incompleto o con un tipo equivocado se rechaza; nunca se completa por su cuenta.</summary>
public static class CommandJson
{
    public static JsonSerializerOptions Options { get; } = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower, allowIntegerValues: false) },
        NumberHandling = JsonNumberHandling.Strict,
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };
}
