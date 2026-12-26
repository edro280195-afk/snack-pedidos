using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Schedules;

public sealed class StaffShift : BusinessEntity
{
    public Guid StaffMemberId { get; set; }
    public DateTimeOffset StartsAt { get; set; }
    public DateTimeOffset EndsAt { get; set; }
}
