namespace SnackPedidos.Api.Schedules;

public sealed record ShiftPerson(Guid Id, string Name, string? Color, bool Active);

/// <summary>Las horas van como se leen en el reloj de la tienda.</summary>
public sealed record ShiftView(Guid Id, Guid StaffMemberId, DateOnly Date, TimeOnly StartsAt, TimeOnly EndsAt, int Minutes);

/// <param name="Week">El lunes con el que empieza.</param>
/// <param name="CanCopy">La semana anterior tiene turnos.</param>
public sealed record ShiftWeek(
    DateOnly Week, DateOnly Today, bool CanCopy, IReadOnlyList<ShiftPerson> People, IReadOnlyList<ShiftView> Shifts);

/// <summary>El mismo turno en uno o varios días.</summary>
public sealed record AddShiftsRequest(Guid StaffMemberId, IReadOnlyList<DateOnly> Dates, TimeOnly StartsAt, TimeOnly EndsAt);

public sealed record ChangeShiftRequest(DateOnly Date, TimeOnly StartsAt, TimeOnly EndsAt);

public sealed record CopyWeekRequest(DateOnly Week);

/// <param name="Skipped">Los que se encimaban con otro turno, o de alguien que ya no trabaja aquí.</param>
public sealed record WeekCopied(int Copied, int Skipped);
