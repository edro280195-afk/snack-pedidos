using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Customers;

public sealed class Notice : BusinessEntity
{
    public Guid OrderId { get; set; }
    public Guid PushSubscriptionId { get; set; }
    public NoticeStatus Status { get; set; }
    public int Attempts { get; set; }
    public DateTimeOffset SendAfter { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public string? LastError { get; set; }
}
