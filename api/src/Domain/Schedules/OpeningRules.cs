namespace SnackPedidos.Domain.Schedules;

/// <summary>De qué hora a qué hora abre. Si cierra antes de lo que abre, cierra al día siguiente; si es igual, son 24 horas.</summary>
public sealed record OpeningRange(TimeOnly OpensAt, TimeOnly ClosesAt)
{
    public bool ClosesNextDay => ClosesAt <= OpensAt;
}

public sealed record WeekdayRange(DayOfWeek Weekday, OpeningRange Range);

/// <param name="Range">Vacío: ese día no abre.</param>
public sealed record SpecialOpening(DateOnly Date, OpeningRange? Range);

public sealed record Opening(DateTimeOffset OpensAt, DateTimeOffset ClosesAt);

/// <summary>El horario que ve el cliente. No abre ni cierra la caja.</summary>
public static class OpeningRules
{
    private const int MinutesPerDay = 24 * 60;
    private const int MinutesPerWeek = 7 * MinutesPerDay;

    /// <summary>Dos horarios de la semana que se enciman, también si uno termina ya empezado el siguiente.</summary>
    public static bool HaveOverlap(IReadOnlyList<WeekdayRange> week)
    {
        var spans = week.Select(ToMinutes).ToList();
        return spans.Index().Any(one => spans.Skip(one.Index + 1).Any(other => Overlap(one.Item, other)));
    }

    /// <summary>
    /// Lo que falta por abrir desde este momento, empezando por lo que ya está abierto, aunque haya abierto ayer. Un día
    /// especial manda sobre el de la semana, y los horarios que se tocan se cuentan como uno solo.
    /// </summary>
    public static IReadOnlyList<Opening> Upcoming(
        IReadOnlyCollection<WeekdayRange> week, IReadOnlyCollection<SpecialOpening> specialDays, StoreClock clock, DateTimeOffset now, int days)
    {
        var today = clock.DateOf(now);
        var openings = Enumerable.Range(-1, days + 1)
            .Select(today.AddDays)
            .SelectMany(date => On(date, week, specialDays).Select(range => clock.Between(date, range.OpensAt, range.ClosesAt)))
            .OrderBy(opening => opening.Start);
        var joined = new List<Opening>();
        foreach (var (start, end) in openings)
        {
            if (joined is [.., var last] && start <= last.ClosesAt)
            {
                joined[^1] = last with { ClosesAt = end > last.ClosesAt ? end : last.ClosesAt };
            }
            else
            {
                joined.Add(new Opening(start, end));
            }
        }

        return [.. joined.Where(opening => opening.ClosesAt > now)];
    }

    /// <summary>A qué horas abre ese día. Vacío: no abre.</summary>
    public static IEnumerable<OpeningRange> On(
        DateOnly date, IReadOnlyCollection<WeekdayRange> week, IReadOnlyCollection<SpecialOpening> specialDays) =>
        specialDays.FirstOrDefault(special => special.Date == date) is { } special
            ? special.Range is { } range ? [range] : []
            : week.Where(entry => entry.Weekday == date.DayOfWeek).Select(entry => entry.Range);

    private static (int Start, int End) ToMinutes(WeekdayRange entry)
    {
        var start = ((int)entry.Weekday * MinutesPerDay) + MinutesOf(entry.Range.OpensAt);
        var length = MinutesOf(entry.Range.ClosesAt) - MinutesOf(entry.Range.OpensAt);
        return (start, start + (entry.Range.ClosesNextDay ? length + MinutesPerDay : length));
    }

    /// <summary>La madrugada del sábado al domingo sigue en el principio de la semana.</summary>
    private static bool Overlap((int Start, int End) one, (int Start, int End) other) =>
        new[] { -MinutesPerWeek, 0, MinutesPerWeek }.Any(shift => one.Start < other.End + shift && other.Start + shift < one.End);

    private static int MinutesOf(TimeOnly time) => (time.Hour * 60) + time.Minute;
}
