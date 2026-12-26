using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Schedules;

public sealed class Attendance : BusinessEntity
{
    public Guid StaffMemberId { get; set; }
    public DateTimeOffset CheckInAt { get; set; }
    public DateTimeOffset? CheckOutAt { get; set; }
    public Guid? CorrectedBy { get; set; }

    /// <summary>Valores anteriores a la corrección, en JSON.</summary>
    public string? PreviousValue { get; set; }
}
