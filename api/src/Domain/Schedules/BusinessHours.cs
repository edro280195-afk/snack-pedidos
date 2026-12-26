using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Schedules;

public sealed class BusinessHours : BusinessEntity
{
    public DayOfWeek Weekday { get; set; }
    public TimeOnly OpensAt { get; set; }
    public TimeOnly ClosesAt { get; set; }
    public bool ClosesNextDay { get; set; }
}
