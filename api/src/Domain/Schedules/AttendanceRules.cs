namespace SnackPedidos.Domain.Schedules;

/// <summary>Las cuentas de entradas y salidas. La tableta usa las mismas: web/projects/shared/src/lib/sales/attendance-rules.ts.</summary>
public static class AttendanceRules
{
    /// <summary>Pasado este tiempo ya no es alguien trabajando: se le olvidó registrar su salida.</summary>
    public static readonly TimeSpan LongestShift = TimeSpan.FromHours(16);

    public static bool IsWorking(DateTimeOffset checkInAt, DateTimeOffset at) => at - checkInAt < LongestShift;

    /// <summary>
    /// Minutos entre las dos horas que se ven en pantalla. Así la suma sale igual que hecha a mano, aunque se haya entrado
    /// a las 4:02:50, y cuenta bien al cruzar la medianoche o en un cambio de horario.
    /// </summary>
    public static int WorkedMinutes(DateTimeOffset from, DateTimeOffset to) => (int)(ToMinute(to) - ToMinute(from)).TotalMinutes;

    public static DateTimeOffset ToMinute(DateTimeOffset at) => at.AddTicks(-(at.Ticks % TimeSpan.TicksPerMinute));

    /// <summary>Con minutos completos: salir y volver a entrar en el mismo minuto no se encima.</summary>
    public static bool Overlap(DateTimeOffset start, DateTimeOffset end, DateTimeOffset otherStart, DateTimeOffset otherEnd) =>
        ToMinute(start) < ToMinute(otherEnd) && ToMinute(otherStart) < ToMinute(end);
}
