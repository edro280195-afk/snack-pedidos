using SnackPedidos.Api.Commands;
using SnackPedidos.Domain.Schedules;

namespace SnackPedidos.Api.Schedules;

/// <summary>Entrada o salida desde una tableta. Con PIN o con contraseña: no hace falta tener la sesión abierta.</summary>
/// <param name="AttendanceId">El de la entrada nueva.</param>
public sealed record MarkAttendanceRequest(
    Guid CommandId, Guid AttendanceId, Guid StaffMemberId, AttendanceKind Kind, string? Pin = null, string? Password = null);

/// <param name="Minutes">Lo que trabajó. Vacío en una entrada.</param>
public sealed record AttendanceReceipt(DateTimeOffset CheckInAt, DateTimeOffset? CheckOutAt, int? Minutes);

public enum AttendanceState
{
    Working,
    Done,

    /// <summary>Se le olvidó registrar su salida.</summary>
    MissingCheckOut,
    Removed,
}

/// <param name="PreviousCheckInAt">Vacío si no existía.</param>
/// <param name="PreviousCheckOutAt">Vacío si no tenía salida.</param>
public sealed record CorrectionView(
    AttendanceCorrectionKind Kind, string By, DateTimeOffset At, DateTimeOffset? PreviousCheckInAt, DateTimeOffset? PreviousCheckOutAt);

/// <param name="Date">Día de la entrada en la ciudad de la tienda. Ahí cuentan todas sus horas, aunque salga al día siguiente.</param>
/// <param name="Minutes">Vacío si todavía no se sabe.</param>
/// <param name="Unconfirmed">Se registró sin internet y nadie lo ha corregido.</param>
/// <param name="Corrections">De la más nueva a la más vieja.</param>
public sealed record AttendanceEntry(
    Guid Id,
    DateOnly Date,
    DateTimeOffset CheckInAt,
    DateTimeOffset? CheckOutAt,
    AttendanceState State,
    int? Minutes,
    bool Unconfirmed,
    IReadOnlyList<CorrectionView> Corrections);

public sealed record PersonAttendance(
    Guid Id, string Name, string? Color, bool Active, int WorkedMinutes, int ScheduledMinutes, IReadOnlyList<AttendanceEntry> Entries);

/// <param name="Week">El lunes con el que empieza.</param>
public sealed record AttendanceWeek(DateOnly Week, DateOnly Today, IReadOnlyList<PersonAttendance> People);

/// <summary>Una asistencia que se le olvidó registrar a alguien. Si sale antes de lo que entra, salió al día siguiente.</summary>
public sealed record AddAttendanceRequest(Guid StaffMemberId, DateOnly Date, TimeOnly CheckIn, TimeOnly CheckOut);

/// <param name="CheckOut">Vacío solo si todavía no tenía salida.</param>
public sealed record CorrectAttendanceRequest(DateOnly Date, TimeOnly CheckIn, TimeOnly? CheckOut = null);
