using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;

namespace SnackPedidos.Domain.Reports;

/// <summary>Lo que pasó en los días que se consultan, ya sin práctica. Con esto se hacen todas las cuentas.</summary>
public sealed record ReportData(
    IReadOnlyList<ReportedDay> Days,
    IReadOnlyList<ReportedOrder> Orders,
    IReadOnlyList<ReportedItem> Items,
    IReadOnlyList<ReportedPayment> Payments,
    IReadOnlyList<ReportedMovement> Movements,
    IReadOnlyList<ReportedCancel> Cancels,
    IReadOnlyList<ReportedStock> Stock,
    IReadOnlyList<ReportedAttendance> Attendances,
    IReadOnlyList<ReportedOutage> Outages);

public sealed record ReportedDay(
    Guid Id,
    DateOnly LabelDate,
    int Sequence,
    DateTimeOffset OpenedAt,
    string OpenedBy,
    DateTimeOffset? ClosedAt,
    string? ClosedBy,
    decimal? Expected,
    decimal? Counted,
    string? DifferenceReason);

public sealed record ReportedOrder(
    Guid Id,
    Guid DayId,
    int Folio,
    string? FolioLetter,
    string? CustomerName,
    OrderStatus Status,
    string? CancelReason,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ReadyAt,
    DateTimeOffset? DeliveredAt,
    DateTimeOffset? CancelledAt);

public sealed record ReportedItem(
    Guid OrderId,
    Guid ProductId,
    string ProductName,
    decimal UnitPrice,
    bool AddedLater,
    RequestState RequestState,
    DateTimeOffset? DoneAt,
    DateTimeOffset? CancelledAt,
    string? CancelReason);

/// <summary>Solo los que cuentan: una transferencia que nunca cayó no llega aquí.</summary>
public sealed record ReportedPayment(Guid DayId, PaymentKind Kind, PaymentMethod Method, decimal Amount);

public sealed record ReportedMovement(Guid DayId, CashMovementKind Kind, string Reason, decimal Amount);

/// <summary>Quién canceló algo y a qué hora, del historial del pedido.</summary>
public sealed record ReportedCancel(Guid OrderId, DateTimeOffset At, string? Person);

/// <param name="IsFirstCount">La primera vez que se contó: es con cuánto empezó, no una corrección.</param>
public sealed record ReportedStock(
    Guid SupplyId, string Name, SupplyUnit Unit, StockMovementKind Kind, decimal Quantity, bool IsFirstCount);

public sealed record ReportedAttendance(Guid StaffMemberId, string Name, DateTimeOffset CheckInAt, DateTimeOffset? CheckOutAt);

public sealed record ReportedOutage(DateTimeOffset Start, DateTimeOffset End);
