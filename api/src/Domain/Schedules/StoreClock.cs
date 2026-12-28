namespace SnackPedidos.Domain.Schedules;

/// <summary>
/// La hora en la ciudad de la tienda. Todo se guarda en UTC; esto solo traduce lo que alguien escribe o lee en un reloj
/// de pared, también en las ciudades de la frontera, donde sí cambia el horario.
/// </summary>
public sealed class StoreClock(string timezone)
{
    private readonly TimeZoneInfo _zone = TimeZoneInfo.FindSystemTimeZoneById(timezone);

    public DateOnly DateOf(DateTimeOffset at) => DateOnly.FromDateTime(Local(at));

    /// <summary>Sin segundos, como se ve en pantalla.</summary>
    public TimeOnly TimeOf(DateTimeOffset at)
    {
        var local = Local(at);
        return new TimeOnly(local.Hour, local.Minute);
    }

    public DateTimeOffset At(DateOnly date, TimeOnly time)
    {
        var local = date.ToDateTime(time);
        if (_zone.IsInvalidTime(local))
        {
            // La hora que se salta en primavera no existe: cuenta como una hora después.
            local = local.AddHours(1);
        }

        // La que se repite en otoño cuenta como la primera de las dos.
        var offset = _zone.IsAmbiguousTime(local) ? _zone.GetAmbiguousTimeOffsets(local).Max() : _zone.GetUtcOffset(local);
        return new DateTimeOffset(local, offset).ToUniversalTime();
    }

    /// <summary>De una hora a otra. Si termina antes de lo que empieza, termina al día siguiente.</summary>
    public (DateTimeOffset Start, DateTimeOffset End) Between(DateOnly date, TimeOnly from, TimeOnly to) =>
        (At(date, from), At(to <= from ? date.AddDays(1) : date, to));

    /// <summary>De lunes a domingo.</summary>
    public (DateTimeOffset Start, DateTimeOffset End) WeekOf(DateOnly monday) =>
        (At(monday, TimeOnly.MinValue), At(monday.AddDays(7), TimeOnly.MinValue));

    /// <summary>Una fecha absurda en la dirección no debe llegar a las cuentas.</summary>
    public static bool IsUsable(DateOnly date) => date.Year is >= 2020 and <= 2100;

    public static DateOnly MondayOf(DateOnly date) => date.AddDays(-(((int)date.DayOfWeek + 6) % 7));

    private DateTime Local(DateTimeOffset at) => TimeZoneInfo.ConvertTime(at, _zone).DateTime;
}
