namespace SnackPedidos.Api.Schedules;

/// <param name="Weekday">0 es domingo.</param>
/// <param name="ClosesAt">Si es antes de abrir, cierra al día siguiente. Si es igual, abre 24 horas.</param>
public sealed record WeekdayHours(int Weekday, TimeOnly OpensAt, TimeOnly ClosesAt);

/// <summary>Un día distinto a los demás. Sin horas, ese día no abre.</summary>
public sealed record SpecialDayView(DateOnly Date, TimeOnly? OpensAt, TimeOnly? ClosesAt);

public sealed record OpeningHoursView(DateOnly Today, IReadOnlyList<WeekdayHours> Week, IReadOnlyList<SpecialDayView> SpecialDays);

public sealed record SaveWeekRequest(IReadOnlyList<WeekdayHours> Week);

public sealed record SaveSpecialDayRequest(TimeOnly? OpensAt = null, TimeOnly? ClosesAt = null);

public sealed record OpeningView(DateTimeOffset OpensAt, DateTimeOffset ClosesAt);

/// <summary>Lo que ve el cliente. Las horas se muestran en la ciudad de la tienda, no en la de su celular.</summary>
/// <param name="Upcoming">Lo que falta por abrir. El primero puede estar abierto ahora.</param>
/// <param name="Days">Los siete días que siguen, desde hoy, ya con los especiales.</param>
public sealed record StoreHoursView(string Timezone, IReadOnlyList<OpeningView> Upcoming, IReadOnlyList<StoreDayView> Days);

/// <param name="Ranges">Vacío: ese día no abre.</param>
public sealed record StoreDayView(DateOnly Date, IReadOnlyList<ClockRange> Ranges);

public sealed record ClockRange(TimeOnly OpensAt, TimeOnly ClosesAt);
