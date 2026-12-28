using SnackPedidos.Api.Supplies;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Reports;

namespace SnackPedidos.Api.Reports;

/// <param name="From">Primer día de venta que se consultó.</param>
/// <param name="Latest">El día de venta más reciente que cuenta. Sin ninguno, la fecha de hoy.</param>
/// <param name="First">El primero que cuenta: antes de él no hay nada que ver.</param>
/// <param name="Trial">Los días de la prueba, si ya empezó una.</param>
/// <param name="IsPractice">Todavía practica: nada de lo que haga aparece aquí.</param>
public sealed record ReportView(
    DateOnly From,
    DateOnly To,
    DateOnly Latest,
    DateOnly? First,
    ReportPeriod? Trial,
    bool IsPractice,
    Report Report,
    int NoticesSent,
    int NoticesFailed);

public sealed record ReportPeriod(DateOnly From, DateOnly To);

/// <summary>Lo primero que ve el dueño: cómo va el día y qué lo necesita.</summary>
/// <param name="Day">El que está abierto o, si no hay, el último que se cerró.</param>
/// <param name="Working">Quién registró su entrada y sigue ahí.</param>
public sealed record TodayView(TodayDay? Day, IReadOnlyList<StockAlertView> StockAlerts, IReadOnlyList<PersonWorking> Working);

/// <param name="Sales">Productos que cuentan de los pedidos no cancelados.</param>
/// <param name="Pending">Lo que todavía deben los pedidos.</param>
public sealed record TodayDay(
    Guid Id,
    DateOnly LabelDate,
    int Sequence,
    bool IsPractice,
    DateTimeOffset OpenedAt,
    string OpenedBy,
    DateTimeOffset? ClosedAt,
    int Orders,
    decimal Sales,
    MoneyByMethod Collected,
    decimal Pending,
    int Preparing,
    int Ready);

public sealed record PersonWorking(Guid Id, string Name, string? Color, StaffRole Role, DateTimeOffset Since);
