using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;

namespace SnackPedidos.Domain.Reports;

/// <param name="Orders">Pedidos no cancelados.</param>
/// <param name="AddedItems">Productos que se agregaron después de enviar el pedido.</param>
/// <param name="TypicalWaitMinutes">La mitad de los pedidos esperó menos. Vacío si ninguno ha estado listo.</param>
public sealed record Report(
    int Orders,
    decimal Sales,
    int AddedItems,
    decimal AddedSales,
    decimal? TypicalWaitMinutes,
    MoneyByMethod Collected,
    IReadOnlyList<ReportDay> Days,
    IReadOnlyList<ReportHour> Hours,
    IReadOnlyList<ReportProduct> Products,
    IReadOnlyList<ReportMovement> Movements,
    IReadOnlyList<ReportCancel> CancelsByReason,
    IReadOnlyList<ReportCancel> CancelsByPerson,
    IReadOnlyList<ReportSupply> Supplies,
    IReadOnlyList<ReportPerson> Staff,
    int OfflineMinutes);

/// <summary>Pagos menos devoluciones.</summary>
public sealed record MoneyByMethod(decimal Cash, decimal Card, decimal Transfer);

/// <param name="Expected">Vacío mientras el día siga abierto.</param>
public sealed record ReportDay(
    Guid Id,
    DateOnly LabelDate,
    int Sequence,
    DateTimeOffset OpenedAt,
    string OpenedBy,
    DateTimeOffset? ClosedAt,
    string? ClosedBy,
    int Orders,
    decimal Sales,
    MoneyByMethod Collected,
    decimal? Expected,
    decimal? Counted,
    string? DifferenceReason);

/// <param name="Hour">Hora local, de 0 a 23.</param>
public sealed record ReportHour(int Hour, int Orders);

public sealed record ReportProduct(Guid ProductId, string Name, int Units, decimal Sales);

public sealed record ReportMovement(CashMovementKind Kind, string Reason, int Times, decimal Amount);

/// <param name="Name">El motivo o la persona. Vacío si no se dijo.</param>
/// <param name="Orders">Pedidos completos.</param>
/// <param name="Items">Productos, también los de los pedidos completos.</param>
/// <param name="Wasted">Los que ya estaban hechos.</param>
public sealed record ReportCancel(string? Name, int Orders, int Items, int Wasted, decimal WastedAmount);

/// <param name="Used">Lo que la app calculó, con todo y merma.</param>
/// <param name="Counted">Lo que se gastó según los conteos. Vacío si no se contó en esos días.</param>
public sealed record ReportSupply(Guid SupplyId, string Name, SupplyUnit Unit, decimal Used, decimal? Counted);

/// <param name="Incomplete">Asistencias sin salida: no suman horas.</param>
public sealed record ReportPerson(Guid StaffMemberId, string Name, int Shifts, int Minutes, int Incomplete);
