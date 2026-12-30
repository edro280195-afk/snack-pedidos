using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Api.Administration;

/// <summary>Los cortes de un mes. Se avanza solo entre meses que sí tienen algo.</summary>
/// <param name="Open">El día que se está vendiendo ahora, sin importar el mes que se consulte.</param>
/// <param name="Month">Por ejemplo "2026-12". Vacío si nunca se ha abierto caja.</param>
public sealed record ClosingMonth(
    ClosingSummary? Open, string? Month, string? PreviousMonth, string? NextMonth, IReadOnlyList<ClosingSummary> Closings);

/// <param name="Collected">Pagos menos devoluciones, de todas las formas de pago.</param>
/// <param name="Difference">Lo contado menos lo esperado. Vacío mientras el día siga abierto.</param>
public sealed record ClosingSummary(
    Guid Id,
    DateOnly LabelDate,
    int Sequence,
    bool IsPractice,
    DateTimeOffset OpenedAt,
    string OpenedBy,
    DateTimeOffset? ClosedAt,
    string? ClosedBy,
    decimal Collected,
    decimal? Difference);

/// <summary>Todo lo que pasó con el dinero de un día: quién, cuánto, cómo y desde qué tableta.</summary>
public sealed record ClosingDetail(
    Guid Id,
    DateOnly LabelDate,
    int Sequence,
    bool IsPractice,
    ClosingMoment Opened,
    decimal OpeningCash,
    ClosingMoment? Closed,
    ClosingResult? Result,
    IReadOnlyList<ClosingCount> Counts,
    IReadOnlyList<ClosingMovement> Movements,
    IReadOnlyList<CollectedBy> ByPerson,
    IReadOnlyList<CollectedBy> ByDevice,
    IReadOnlyList<ClosingPayment> Payments,
    IReadOnlyList<ClosingPrice> Prices);

/// <param name="SignedIn">Falso si se hizo sin internet y no se pudo confirmar que esa persona hubiera entrado.</param>
public sealed record ClosingMoment(DateTimeOffset At, string Person, string Device, bool SignedIn);

/// <summary>Con el día abierto no existe: ver lo esperado antes de contar haría inútil el conteo.</summary>
public sealed record ClosingResult(IReadOnlyList<ClosingMethod> Methods, string? DifferenceReason, decimal LeftForNext);

public sealed record ClosingMethod(PaymentMethod Method, decimal Expected, decimal Counted);

/// <param name="Attempt">1 es el primero, hecho sin ver lo esperado. 2 es el último, si se volvió a contar.</param>
public sealed record ClosingCount(CashCountKind Kind, int Attempt, decimal Total, IReadOnlyList<ClosingCountLine> Lines);

public sealed record ClosingCountLine(decimal Denomination, int Quantity);

public sealed record ClosingMovement(
    Guid Id, CashMovementKind Kind, string Reason, decimal Amount, string Person, string Device, bool SignedIn, DateTimeOffset CreatedAt);

/// <summary>Lo que cobró una persona o una tableta, ya sin lo que devolvió.</summary>
public sealed record CollectedBy(Guid Id, string Name, int Payments, decimal Cash, decimal Card, decimal Transfer, decimal Refunded);

/// <summary>Un producto que no se cobró al precio del menú. Casi siempre se vendió sin internet justo cuando cambió.</summary>
/// <param name="Person">Quien lo registró.</param>
public sealed record ClosingPrice(
    Guid Id,
    int Folio,
    string? FolioLetter,
    string? CustomerName,
    string ProductName,
    decimal Charged,
    decimal MenuPrice,
    string Person,
    string? Device,
    DateTimeOffset CreatedAt);

/// <param name="OrderDate">Solo si el pedido es de otro día.</param>
/// <param name="VoidedAt">La transferencia nunca cayó: ya no cuenta.</param>
public sealed record ClosingPayment(
    Guid Id,
    int Folio,
    string? FolioLetter,
    DateOnly? OrderDate,
    string? CustomerName,
    PaymentKind Kind,
    PaymentMethod Method,
    decimal Amount,
    decimal? Tendered,
    decimal? ChangeGiven,
    string Person,
    string Device,
    bool SignedIn,
    DateTimeOffset? VoidedAt,
    DateTimeOffset CreatedAt);
