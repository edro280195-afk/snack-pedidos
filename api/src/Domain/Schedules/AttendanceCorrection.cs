using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Schedules;

/// <summary>Quién cambió una asistencia y cómo estaba antes. Solo se agregan: una segunda corrección no borra la primera.</summary>
public sealed class AttendanceCorrection : BusinessEntity
{
    public Guid AttendanceId { get; set; }
    public AttendanceCorrectionKind Kind { get; set; }
    public Guid CorrectedBy { get; set; }
    public DateTimeOffset CorrectedAt { get; set; }

    /// <summary>Vacío si no existía.</summary>
    public DateTimeOffset? PreviousCheckInAt { get; set; }

    /// <summary>Vacío si no tenía salida.</summary>
    public DateTimeOffset? PreviousCheckOutAt { get; set; }
}
