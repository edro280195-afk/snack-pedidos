using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Schedules;

/// <summary>Entradas y salidas: registrarlas desde una tableta, consultarlas por semana y corregirlas.</summary>
public sealed class AttendanceService(
    AppDbContext db,
    CurrentAccess access,
    IdentityCheck identity,
    CommandProcessor commands,
    DeviceNotifier notifier,
    TimeProvider clock)
{
    /// <summary>
    /// Pasa por el mismo camino que cualquier otro cambio de una tableta, así que repetirlo no registra dos veces. La hora
    /// la pone el servidor.
    /// </summary>
    public async Task<IResult> MarkAsync(MarkAttendanceRequest request, CancellationToken cancellationToken)
    {
        if (request.CommandId == Guid.Empty || request.AttendanceId == Guid.Empty)
        {
            return Problems.Invalid("Revisa los datos");
        }

        // La tele está a la vista de todos y no la opera nadie.
        if (access.RequiredDevice.Role == DeviceRole.Tv)
        {
            return Problems.Forbidden("device_without_people", "En esta pantalla no se registra la entrada");
        }

        if (await identity.FindProblemAsync(request.StaffMemberId, request.Pin, request.Password, cancellationToken) is { } problem)
        {
            return problem;
        }

        var payload = JsonSerializer.SerializeToElement(new AttendanceMarkPayload(request.AttendanceId, request.Kind), CommandJson.Options);
        var command = new CommandEnvelope(request.CommandId, "attendance.mark", request.StaffMemberId, clock.GetUtcNow(), payload);
        var result = (await commands.ApplyAsync([command], cancellationToken, confirmed: request.StaffMemberId)).Results[0];
        if (result.Code is not null)
        {
            return Problems.Conflict(result.Code, result.Reason!);
        }

        var marked = await db.InTransactionAsync(
            token =>
            {
                var mine = db.Set<Attendance>().AsNoTracking().Where(attendance => attendance.StaffMemberId == request.StaffMemberId);
                return request.Kind == AttendanceKind.In
                    ? mine.SingleAsync(attendance => attendance.Id == request.AttendanceId, token)
                    : mine.Where(attendance => attendance.CheckOutAt != null)
                        .OrderByDescending(attendance => attendance.CheckOutAt)
                        .FirstAsync(token);
            },
            cancellationToken);
        return Results.Ok(new AttendanceReceipt(
            marked.CheckInAt,
            marked.CheckOutAt,
            marked.CheckOutAt is { } checkOutAt ? AttendanceRules.WorkedMinutes(marked.CheckInAt, checkOutAt) : null));
    }

    /// <param name="day">Cualquier día de la semana que se quiere ver. Vacío: la actual.</param>
    public Task<AttendanceWeek> ReadWeekAsync(DateOnly? day, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                var now = clock.GetUtcNow();
                var store = new StoreClock(access.Business!.Timezone);
                var today = store.DateOf(now);
                var monday = StoreClock.MondayOf(day ?? today);
                var (start, end) = store.WeekOf(monday);
                var entries = (await db.Set<Attendance>().AsNoTracking()
                        .Where(attendance => attendance.CheckInAt >= start && attendance.CheckInAt < end)
                        .OrderBy(attendance => attendance.CheckInAt)
                        .ToListAsync(token))
                    .ToLookup(attendance => attendance.StaffMemberId);
                var shifts = (await db.Set<StaffShift>().AsNoTracking()
                        .Where(shift => shift.StartsAt >= start && shift.StartsAt < end)
                        .ToListAsync(token))
                    .ToLookup(shift => shift.StaffMemberId);
                var people = await db.Set<StaffMember>().AsNoTracking().OrderBy(staff => staff.CreatedAt).ToListAsync(token);
                var names = people.ToDictionary(person => person.Id, person => person.Name);
                var ids = entries.SelectMany(group => group).Select(attendance => attendance.Id).ToList();
                var corrections = (await db.Set<AttendanceCorrection>().AsNoTracking()
                        .Where(correction => ids.Contains(correction.AttendanceId))
                        .OrderByDescending(correction => correction.CorrectedAt).ThenByDescending(correction => correction.Id)
                        .ToListAsync(token))
                    .ToLookup(
                        correction => correction.AttendanceId,
                        correction => new CorrectionView(
                            correction.Kind,
                            names[correction.CorrectedBy],
                            correction.CorrectedAt,
                            correction.PreviousCheckInAt,
                            correction.PreviousCheckOutAt));

                return new AttendanceWeek(
                    monday,
                    today,
                    [
                        .. people
                            .Where(person => person.Active || entries.Contains(person.Id))
                            .Select(person => Describe(person, entries[person.Id], shifts[person.Id])),
                    ]);

                PersonAttendance Describe(StaffMember person, IEnumerable<Attendance> attendances, IEnumerable<StaffShift> planned)
                {
                    List<AttendanceEntry> shown = [.. attendances.Select(attendance => Show(attendance, [.. corrections[attendance.Id]], store, now))];
                    return new PersonAttendance(
                        person.Id,
                        person.Name,
                        person.Color,
                        person.Active,
                        shown.Sum(entry => entry.Minutes ?? 0),
                        planned.Sum(shift => AttendanceRules.WorkedMinutes(shift.StartsAt, shift.EndsAt)),
                        shown);
                }
            },
            cancellationToken);

    public Task<IResult> AddAsync(AddAttendanceRequest request, CancellationToken cancellationToken) =>
        EditAsync(
            async (now, token) =>
            {
                if (!await db.Set<StaffMember>().AnyAsync(staff => staff.Id == request.StaffMemberId, token))
                {
                    return Problems.NotFound("No encontramos a esa persona");
                }

                var attendance = new Attendance
                {
                    StaffMemberId = request.StaffMemberId,
                    CheckInAt = Clock.At(request.Date, request.CheckIn),
                    CheckInConfirmed = true,
                    CheckOutAt = EndOf(request.Date, request.CheckIn, request.CheckOut),
                    CheckOutConfirmed = true,
                };
                if (await FindProblemAsync(attendance, now, token) is { } problem)
                {
                    return problem;
                }

                db.Add(attendance);
                db.Add(Correction(attendance.Id, AttendanceCorrectionKind.Added, now));
                return Results.NoContent();
            },
            cancellationToken);

    public Task<IResult> CorrectAsync(Guid id, CorrectAttendanceRequest request, CancellationToken cancellationToken) =>
        EditAsync(
            async (now, token) =>
            {
                if (await FindAsync(id, token) is not { } attendance)
                {
                    return Problems.NotFound("No encontramos esa asistencia");
                }

                if (request.CheckOut is null && attendance.CheckOutAt is not null)
                {
                    return Problems.Invalid("Falta la hora de salida");
                }

                var correction = Correction(id, AttendanceCorrectionKind.Changed, now, attendance);
                attendance.CheckInAt = Keep(attendance.CheckInAt, Clock.At(request.Date, request.CheckIn));
                if (request.CheckOut is { } checkOut)
                {
                    attendance.CheckOutAt = Keep(attendance.CheckOutAt, EndOf(request.Date, request.CheckIn, checkOut));
                    attendance.CheckOutConfirmed ??= true;
                    attendance.MissingCheckOut = false;
                }

                if (attendance.CheckInAt == correction.PreviousCheckInAt && attendance.CheckOutAt == correction.PreviousCheckOutAt)
                {
                    return Results.NoContent();
                }

                if (await FindProblemAsync(attendance, now, token) is { } problem)
                {
                    return problem;
                }

                db.Add(correction);
                return Results.NoContent();
            },
            cancellationToken);

    /// <summary>No se borra: deja de contar y se sigue viendo quién la quitó.</summary>
    public Task<IResult> RemoveAsync(Guid id, CancellationToken cancellationToken) =>
        EditAsync(
            async (now, token) =>
            {
                if (await FindAsync(id, token) is not { } attendance)
                {
                    return Problems.NotFound("No encontramos esa asistencia");
                }

                db.Add(Correction(id, AttendanceCorrectionKind.Removed, now, attendance));
                attendance.RemovedAt = now;
                return Results.NoContent();
            },
            cancellationToken);

    private StoreClock Clock => new(access.Business!.Timezone);

    private static AttendanceEntry Show(Attendance attendance, IReadOnlyList<CorrectionView> corrections, StoreClock store, DateTimeOffset now)
    {
        var state = attendance switch
        {
            { RemovedAt: not null } => AttendanceState.Removed,
            { CheckOutAt: not null } => AttendanceState.Done,
            { MissingCheckOut: false } when AttendanceRules.IsWorking(attendance.CheckInAt, now) => AttendanceState.Working,
            _ => AttendanceState.MissingCheckOut,
        };
        return new AttendanceEntry(
            attendance.Id,
            store.DateOf(attendance.CheckInAt),
            attendance.CheckInAt,
            attendance.CheckOutAt,
            state,
            state == AttendanceState.Done ? AttendanceRules.WorkedMinutes(attendance.CheckInAt, attendance.CheckOutAt!.Value) : null,
            corrections.Count == 0 && (!attendance.CheckInConfirmed || attendance.CheckOutConfirmed == false),
            corrections);
    }

    private Task<Attendance?> FindAsync(Guid id, CancellationToken cancellationToken) =>
        db.Set<Attendance>().SingleOrDefaultAsync(attendance => attendance.Id == id && attendance.RemovedAt == null, cancellationToken);

    /// <summary>Si en pantalla dice lo mismo, no cambió: se queda la hora exacta, con sus segundos.</summary>
    private static DateTimeOffset Keep(DateTimeOffset? before, DateTimeOffset written) =>
        before is { } exact && AttendanceRules.ToMinute(exact) == written ? exact : written;

    /// <summary>Si sale antes de lo que entra, salió al día siguiente.</summary>
    private DateTimeOffset EndOf(DateOnly date, TimeOnly checkIn, TimeOnly checkOut) =>
        checkIn == checkOut ? Clock.At(date, checkOut) : Clock.Between(date, checkIn, checkOut).End;

    private AttendanceCorrection Correction(Guid id, AttendanceCorrectionKind kind, DateTimeOffset now, Attendance? before = null) => new()
    {
        AttendanceId = id,
        Kind = kind,
        CorrectedBy = access.RequiredPerson.StaffMemberId,
        CorrectedAt = now,
        PreviousCheckInAt = before?.CheckInAt,
        PreviousCheckOutAt = before?.CheckOutAt,
    };

    private async Task<IResult?> FindProblemAsync(Attendance attendance, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (attendance.CheckInAt > now || attendance.CheckOutAt > now)
        {
            return Problems.Invalid("Esa hora todavía no llega");
        }

        if (attendance.CheckOutAt is { } checkOutAt && AttendanceRules.WorkedMinutes(attendance.CheckInAt, checkOutAt) == 0)
        {
            return Problems.Invalid("La salida es igual a la entrada");
        }

        if (attendance.CheckOutAt is null && !attendance.MissingCheckOut && !AttendanceRules.IsWorking(attendance.CheckInAt, now))
        {
            return Problems.Invalid("Falta la hora de salida");
        }

        var others = await db.Set<Attendance>().AsNoTracking()
            .Where(other => other.StaffMemberId == attendance.StaffMemberId
                && other.Id != attendance.Id
                && other.RemovedAt == null
                && other.CheckInAt > attendance.CheckInAt.AddDays(-2)
                && other.CheckInAt < attendance.CheckInAt.AddDays(2))
            .ToListAsync(cancellationToken);
        var (start, end) = Span(attendance);
        return others.Select(Span).Any(other => AttendanceRules.Overlap(start, end, other.Start, other.End))
            ? Problems.Conflict("overlap", "Se encima con otra asistencia de esa persona")
            : null;

        // Quien sigue trabajando ocupa hasta este momento. De una salida olvidada solo se sabe la entrada.
        (DateTimeOffset Start, DateTimeOffset End) Span(Attendance one) => (
            one.CheckInAt,
            one.CheckOutAt ?? (!one.MissingCheckOut && AttendanceRules.IsWorking(one.CheckInAt, now) ? now : one.CheckInAt));
    }

    /// <summary>Hace fila con las tabletas para no pisar una salida que se registre en ese mismo momento, y luego les avisa.</summary>
    private async Task<IResult> EditAsync(Func<DateTimeOffset, CancellationToken, Task<IResult>> change, CancellationToken cancellationToken)
    {
        var (result, revision) = await db.InTransactionAsync(
            async token =>
            {
                var business = await BusinessRow.LockAsync(db, access.BusinessId, token);
                var outcome = await change(clock.GetUtcNow(), token);
                if (outcome is IStatusCodeHttpResult { StatusCode: >= 400 })
                {
                    db.ChangeTracker.Clear();
                    return (outcome, (long?)null);
                }

                await db.SaveChangesAsync(token);
                business.Revision++;
                await BusinessRow.SaveRevisionAsync(db, business, token);
                return (outcome, business.Revision);
            },
            cancellationToken);
        if (revision is { } changed)
        {
            await notifier.ChangedAsync(access.BusinessId, changed, []);
        }

        return result;
    }
}
