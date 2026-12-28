using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Schedules;

namespace SnackPedidos.Api.Schedules;

/// <summary>Turnos, entradas y salidas, y el horario del negocio.</summary>
public static class ScheduleEndpoints
{
    public static void MapSchedules(this IEndpointRouteBuilder routes)
    {
        routes.MapPost("/api/device/attendance", (MarkAttendanceRequest request, AttendanceService service, CancellationToken cancellationToken) =>
            service.MarkAsync(request, cancellationToken)).RequireDevice().RequireRateLimiting(RateLimits.Pin);

        // Las horas las ve quien ve reportes. Corregirlas es solo del dueño, con su contraseña.
        routes.MapGet("/api/admin/attendance", async (DateOnly? week, AttendanceService service, CancellationToken cancellationToken) =>
            IsWeek(week) ? Results.Ok(await service.ReadWeekAsync(week, cancellationToken)) : WrongDate()).RequirePermission(Permission.SeeReports);
        var attendance = routes.MapGroup("/api/admin/attendance").RequirePermission(Permission.ManageBusiness);
        attendance.MapPost("/", async (AddAttendanceRequest request, AttendanceService service, CancellationToken cancellationToken) =>
            StoreClock.IsUsable(request.Date) ? await service.AddAsync(request, cancellationToken) : WrongDate());
        attendance.MapPut("/{id:guid}", async (Guid id, CorrectAttendanceRequest request, AttendanceService service, CancellationToken cancellationToken) =>
            StoreClock.IsUsable(request.Date) ? await service.CorrectAsync(id, request, cancellationToken) : WrongDate());
        attendance.MapDelete("/{id:guid}", (Guid id, AttendanceService service, CancellationToken cancellationToken) =>
            service.RemoveAsync(id, cancellationToken));

        var shifts = routes.MapGroup("/api/admin/shifts").RequirePermission(Permission.ManageOperation);
        shifts.MapGet("/", async (DateOnly? week, ShiftService service, CancellationToken cancellationToken) =>
            IsWeek(week) ? Results.Ok(await service.ReadWeekAsync(week, cancellationToken)) : WrongDate());
        shifts.MapPost("/", async (AddShiftsRequest request, ShiftService service, CancellationToken cancellationToken) =>
            request.Dates.All(StoreClock.IsUsable) ? await service.AddAsync(request, cancellationToken) : WrongDate());
        shifts.MapPost("/copy", async (CopyWeekRequest request, ShiftService service, CancellationToken cancellationToken) =>
            StoreClock.IsUsable(request.Week) ? await service.CopyAsync(request, cancellationToken) : WrongDate());
        shifts.MapPut("/{id:guid}", async (Guid id, ChangeShiftRequest request, ShiftService service, CancellationToken cancellationToken) =>
            StoreClock.IsUsable(request.Date) ? await service.ChangeAsync(id, request, cancellationToken) : WrongDate());
        shifts.MapDelete("/{id:guid}", (Guid id, ShiftService service, CancellationToken cancellationToken) =>
            service.RemoveAsync(id, cancellationToken));

        var hours = routes.MapGroup("/api/admin/hours").RequirePermission(Permission.ManageOperation);
        hours.MapGet("/", async (OpeningHoursService service, CancellationToken cancellationToken) =>
            Results.Ok(await service.ReadAsync(cancellationToken)));
        hours.MapPut("/week", (SaveWeekRequest request, OpeningHoursService service, CancellationToken cancellationToken) =>
            service.SaveWeekAsync(request, cancellationToken));
        hours.MapPut("/special-days/{date}", (DateOnly date, SaveSpecialDayRequest request, OpeningHoursService service, CancellationToken cancellationToken) =>
            service.SaveSpecialDayAsync(date, request, cancellationToken));
        hours.MapDelete("/special-days/{date}", (DateOnly date, OpeningHoursService service, CancellationToken cancellationToken) =>
            service.RemoveSpecialDayAsync(date, cancellationToken));
    }

    private static bool IsWeek(DateOnly? week) => week is not { } date || StoreClock.IsUsable(date);

    private static IResult WrongDate() => Problems.Invalid("Revisa la fecha");
}
