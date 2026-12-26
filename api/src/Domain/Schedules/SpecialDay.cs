using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Schedules;

public sealed class SpecialDay : BusinessEntity
{
    public DateOnly Date { get; set; }
    public bool Closed { get; set; }
    public TimeOnly? OpensAt { get; set; }
    public TimeOnly? ClosesAt { get; set; }
    public bool ClosesNextDay { get; set; }
}
