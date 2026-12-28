using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Schedules;

/// <summary>Los turnos de cada semana. Son un plan: lo que de verdad trabajó cada quien está en las asistencias.</summary>
public sealed class ShiftService(AppDbContext db, CurrentAccess access, TimeProvider clock)
{
    private const int DaysPerWeek = 7;

    private StoreClock Clock => new(access.Business!.Timezone);

    /// <param name="day">Cualquier día de la semana que se quiere ver. Vacío: la actual.</param>
    public Task<ShiftWeek> ReadWeekAsync(DateOnly? day, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                var store = Clock;
                var today = store.DateOf(clock.GetUtcNow());
                var monday = StoreClock.MondayOf(day ?? today);
                var shifts = await InWeek(monday).AsNoTracking().OrderBy(shift => shift.StartsAt).ToListAsync(token);
                var people = await db.Set<StaffMember>()
                    .OrderBy(staff => staff.CreatedAt)
                    .Select(staff => new ShiftPerson(staff.Id, staff.Name, staff.Color, staff.Active))
                    .ToListAsync(token);
                var planned = shifts.Select(shift => shift.StaffMemberId).ToHashSet();
                return new ShiftWeek(
                    monday,
                    today,
                    await InWeek(monday.AddDays(-DaysPerWeek)).AnyAsync(token),
                    [.. people.Where(person => person.Active || planned.Contains(person.Id))],
                    [
                        .. shifts.Select(shift => new ShiftView(
                            shift.Id,
                            shift.StaffMemberId,
                            store.DateOf(shift.StartsAt),
                            store.TimeOf(shift.StartsAt),
                            store.TimeOf(shift.EndsAt),
                            AttendanceRules.WorkedMinutes(shift.StartsAt, shift.EndsAt))),
                    ]);
            },
            cancellationToken);

    public Task<IResult> AddAsync(AddShiftsRequest request, CancellationToken cancellationToken) =>
        EditAsync(
            async token =>
            {
                var dates = request.Dates.Distinct().ToList();
                if (dates.Count is 0 or > DaysPerWeek)
                {
                    return Problems.Invalid("Elige al menos un día");
                }

                if (request.StartsAt == request.EndsAt)
                {
                    return SameTime();
                }

                if (!await db.Set<StaffMember>().AnyAsync(staff => staff.Id == request.StaffMemberId && staff.Active, token))
                {
                    return Problems.NotFound("No encontramos a esa persona");
                }

                var added = dates.ConvertAll(date => Plan(request.StaffMemberId, date, request.StartsAt, request.EndsAt));
                if (await OverlapsAsync(added, token))
                {
                    return Overlap();
                }

                db.AddRange(added);
                return Results.NoContent();
            },
            cancellationToken);

    public Task<IResult> ChangeAsync(Guid id, ChangeShiftRequest request, CancellationToken cancellationToken) =>
        EditAsync(
            async token =>
            {
                if (request.StartsAt == request.EndsAt)
                {
                    return SameTime();
                }

                if (await db.Set<StaffShift>().SingleOrDefaultAsync(shift => shift.Id == id, token) is not { } shift)
                {
                    return NotFound();
                }

                (shift.StartsAt, shift.EndsAt) = Clock.Between(request.Date, request.StartsAt, request.EndsAt);
                return await OverlapsAsync([shift], token) ? Overlap() : Results.NoContent();
            },
            cancellationToken);

    public Task<IResult> RemoveAsync(Guid id, CancellationToken cancellationToken) =>
        EditAsync(
            async token => await db.Set<StaffShift>().Where(shift => shift.Id == id).ExecuteDeleteAsync(token) == 0
                ? NotFound()
                : Results.NoContent(),
            cancellationToken);

    /// <summary>
    /// Repite la semana anterior a la misma hora del reloj, aunque entre las dos haya cambiado el horario. Lo que ya se
    /// había anotado en esta semana se queda como está.
    /// </summary>
    public Task<IResult> CopyAsync(CopyWeekRequest request, CancellationToken cancellationToken) =>
        EditAsync(
            async token =>
            {
                var store = Clock;
                var monday = StoreClock.MondayOf(request.Week);
                var before = await InWeek(monday.AddDays(-DaysPerWeek)).AsNoTracking().OrderBy(shift => shift.StartsAt).ToListAsync(token);
                var active = await db.Set<StaffMember>().Where(staff => staff.Active).Select(staff => staff.Id).ToHashSetAsync(token);
                var copied = 0;
                foreach (var shift in before.Where(shift => active.Contains(shift.StaffMemberId)))
                {
                    var copy = Plan(
                        shift.StaffMemberId,
                        store.DateOf(shift.StartsAt).AddDays(DaysPerWeek),
                        store.TimeOf(shift.StartsAt),
                        store.TimeOf(shift.EndsAt));
                    if (!await OverlapsAsync([copy], token))
                    {
                        db.Add(copy);
                        copied++;
                    }
                }

                return Results.Ok(new WeekCopied(copied, before.Count - copied));
            },
            cancellationToken);

    private static IResult NotFound() => Problems.NotFound("No encontramos ese turno");

    private static IResult SameTime() => Problems.Invalid("La salida es igual a la entrada");

    private static IResult Overlap() => Problems.Conflict("overlap", "Se encima con otro turno de esa persona");

    private IQueryable<StaffShift> InWeek(DateOnly monday)
    {
        var (start, end) = Clock.WeekOf(monday);
        return db.Set<StaffShift>().Where(shift => shift.StartsAt >= start && shift.StartsAt < end);
    }

    private StaffShift Plan(Guid staffMemberId, DateOnly date, TimeOnly startsAt, TimeOnly endsAt)
    {
        var (start, end) = Clock.Between(date, startsAt, endsAt);
        return new StaffShift { StaffMemberId = staffMemberId, StartsAt = start, EndsAt = end };
    }

    /// <summary>Contra los guardados. Los nuevos son el mismo turno en días distintos: entre ellos nunca se enciman.</summary>
    private async Task<bool> OverlapsAsync(List<StaffShift> shifts, CancellationToken cancellationToken)
    {
        var ids = shifts.Select(shift => shift.Id).ToList();
        var staffMemberId = shifts[0].StaffMemberId;
        var from = shifts.Min(shift => shift.StartsAt);
        var to = shifts.Max(shift => shift.EndsAt);
        var others = await db.Set<StaffShift>().AsNoTracking()
            .Where(shift => shift.StaffMemberId == staffMemberId && !ids.Contains(shift.Id) && shift.StartsAt < to && shift.EndsAt > from)
            .ToListAsync(cancellationToken);
        return shifts.Any(shift => others.Any(other =>
            AttendanceRules.Overlap(shift.StartsAt, shift.EndsAt, other.StartsAt, other.EndsAt)));
    }

    /// <summary>De uno en uno por negocio: dos personas acomodando la semana a la vez no enciman turnos.</summary>
    private Task<IResult> EditAsync(Func<CancellationToken, Task<IResult>> change, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                await BusinessRow.LockAsync(db, access.BusinessId, token);
                var result = await change(token);
                if (result is IStatusCodeHttpResult { StatusCode: >= 400 })
                {
                    db.ChangeTracker.Clear();
                    return result;
                }

                await db.SaveChangesAsync(token);
                return result;
            },
            cancellationToken);
}
