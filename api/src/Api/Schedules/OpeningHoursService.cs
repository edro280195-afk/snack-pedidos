using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Schedules;

/// <summary>El horario del negocio. Solo informa al cliente: no abre ni cierra la caja.</summary>
public sealed class OpeningHoursService(AppDbContext db, TimeProvider clock)
{
    private const int MaxRanges = 21;
    private const int UpcomingDays = 8;
    private const int ListedDays = 7;

    /// <summary>Hasta cuándo se puede apartar un día especial.</summary>
    private const int MaxDaysAhead = 400;

    public Task<OpeningHoursView> ReadAsync(CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                var today = (await ReadClockAsync(token)).DateOf(clock.GetUtcNow());
                var special = await SpecialDaysFrom(today).ToListAsync(token);
                return new OpeningHoursView(
                    today, await ReadWeekAsync(token), [.. special.Select(day => new SpecialDayView(day.Date, day.OpensAt, day.ClosesAt))]);
            },
            cancellationToken);

    /// <summary>Lo que necesita la página del cliente. Vacío si el negocio no ha puesto su horario.</summary>
    public Task<StoreHoursView?> ReadForCustomersAsync(CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                var timezone = await db.Set<Business>().Select(business => business.Timezone).SingleAsync(token);
                var store = new StoreClock(timezone);
                var today = store.DateOf(clock.GetUtcNow());
                var (week, special) = await ReadRangesAsync(today, token);
                var upcoming = FindUpcoming(week, special, store);
                return week.Count == 0 && upcoming.Count == 0
                    ? null
                    : new StoreHoursView(
                        timezone,
                        upcoming,
                        [
                            .. Enumerable.Range(0, ListedDays).Select(today.AddDays).Select(date => new StoreDayView(
                                date, [.. OpeningRules.On(date, week, special).Select(range => new ClockRange(range.OpensAt, range.ClosesAt))])),
                        ]);
            },
            cancellationToken);

    /// <summary>Lo que falta por abrir. El primero puede estar abierto ahora. Se llama dentro de una transacción.</summary>
    public async Task<IReadOnlyList<OpeningView>> ReadUpcomingAsync(StoreClock store, CancellationToken cancellationToken)
    {
        var (week, special) = await ReadRangesAsync(store.DateOf(clock.GetUtcNow()), cancellationToken);
        return FindUpcoming(week, special, store);
    }

    public async Task<IResult> SaveWeekAsync(SaveWeekRequest request, CancellationToken cancellationToken)
    {
        if (request.Week.Count > MaxRanges || request.Week.Any(hours => hours is null || hours.Weekday is < 0 or > 6))
        {
            return Problems.Invalid("Revisa el horario");
        }

        if (OpeningRules.HaveOverlap([.. request.Week.Select(ToRange)]))
        {
            return Problems.Invalid("Dos horarios se enciman");
        }

        return await db.InTransactionAsync(
            async token =>
            {
                await db.Set<BusinessHours>().ExecuteDeleteAsync(token);
                db.AddRange(request.Week.Select(ToRange).Select(entry => new BusinessHours
                {
                    Weekday = entry.Weekday,
                    OpensAt = entry.Range.OpensAt,
                    ClosesAt = entry.Range.ClosesAt,
                    ClosesNextDay = entry.Range.ClosesNextDay,
                }));
                await db.SaveChangesAsync(token);
                return Results.NoContent();
            },
            cancellationToken);
    }

    public async Task<IResult> SaveSpecialDayAsync(DateOnly date, SaveSpecialDayRequest request, CancellationToken cancellationToken)
    {
        if (request.OpensAt is null != request.ClosesAt is null)
        {
            return Problems.Invalid("Faltan las horas de ese día");
        }

        return await db.InTransactionAsync(
            async token =>
            {
                var today = (await ReadClockAsync(token)).DateOf(clock.GetUtcNow());
                if (date < today || date > today.AddDays(MaxDaysAhead))
                {
                    return Problems.Invalid("Elige un día de hoy en adelante");
                }

                var day = await db.Set<SpecialDay>().SingleOrDefaultAsync(entity => entity.Date == date, token);
                if (day is null)
                {
                    day = new SpecialDay { Date = date };
                    db.Add(day);
                }

                day.Closed = request.OpensAt is null;
                day.OpensAt = request.OpensAt;
                day.ClosesAt = request.ClosesAt;
                day.ClosesNextDay = request is { OpensAt: { } opensAt, ClosesAt: { } closesAt } && new OpeningRange(opensAt, closesAt).ClosesNextDay;
                await db.SaveChangesAsync(token);
                return Results.NoContent();
            },
            cancellationToken);
    }

    public async Task<IResult> RemoveSpecialDayAsync(DateOnly date, CancellationToken cancellationToken) =>
        await db.InTransactionAsync(
            token => db.Set<SpecialDay>().Where(day => day.Date == date).ExecuteDeleteAsync(token), cancellationToken) == 0
                ? Problems.NotFound("No encontramos ese día")
                : Results.NoContent();

    private List<OpeningView> FindUpcoming(List<WeekdayRange> week, List<SpecialOpening> special, StoreClock store) =>
    [
        .. OpeningRules.Upcoming(week, special, store, clock.GetUtcNow(), UpcomingDays)
            .Select(opening => new OpeningView(opening.OpensAt, opening.ClosesAt)),
    ];

    /// <summary>La semana y los días especiales desde ayer: lo que abrió anoche puede seguir abierto.</summary>
    private async Task<(List<WeekdayRange> Week, List<SpecialOpening> Special)> ReadRangesAsync(
        DateOnly today, CancellationToken cancellationToken) =>
    (
        [.. (await ReadWeekAsync(cancellationToken)).Select(ToRange)],
        [
            .. (await SpecialDaysFrom(today.AddDays(-1)).ToListAsync(cancellationToken)).Select(day => new SpecialOpening(
                day.Date, day is { OpensAt: { } opensAt, ClosesAt: { } closesAt } ? new OpeningRange(opensAt, closesAt) : null)),
        ]
    );

    private static WeekdayRange ToRange(WeekdayHours hours) =>
        new((DayOfWeek)hours.Weekday, new OpeningRange(hours.OpensAt, hours.ClosesAt));

    private async Task<StoreClock> ReadClockAsync(CancellationToken cancellationToken) =>
        new(await db.Set<Business>().Select(business => business.Timezone).SingleAsync(cancellationToken));

    private async Task<List<WeekdayHours>> ReadWeekAsync(CancellationToken cancellationToken) =>
    [
        .. (await db.Set<BusinessHours>().AsNoTracking()
            .OrderBy(hours => hours.Weekday).ThenBy(hours => hours.OpensAt)
            .ToListAsync(cancellationToken))
            .Select(hours => new WeekdayHours((int)hours.Weekday, hours.OpensAt, hours.ClosesAt)),
    ];

    private IQueryable<SpecialDay> SpecialDaysFrom(DateOnly date) =>
        db.Set<SpecialDay>().AsNoTracking().Where(day => day.Date >= date).OrderBy(day => day.Date);
}
