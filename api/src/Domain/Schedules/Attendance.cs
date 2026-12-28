using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Schedules;

/// <summary>Una entrada con su salida. Nunca se borra: si se quita, queda marcada y deja de contar.</summary>
public sealed class Attendance : BusinessEntity
{
    public Guid StaffMemberId { get; set; }
    public DateTimeOffset CheckInAt { get; set; }
    public DateTimeOffset? CheckOutAt { get; set; }

    /// <summary>La persona puso su PIN o su contraseña. Sin internet solo la tableta puede revisarlo.</summary>
    public bool CheckInConfirmed { get; set; }

    /// <summary>Vacío mientras no haya salida.</summary>
    public bool? CheckOutConfirmed { get; set; }

    /// <summary>Se le olvidó registrar su salida y ya entró otra vez. No suma horas hasta que se corrija.</summary>
    public bool MissingCheckOut { get; set; }

    public DateTimeOffset? RemovedAt { get; set; }
}
