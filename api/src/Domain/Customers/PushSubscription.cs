using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Customers;

public sealed class PushSubscription : BusinessEntity
{
    public Guid VisitorId { get; set; }
    public required string Endpoint { get; set; }
    public required string P256dh { get; set; }
    public required string Auth { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LastSuccessAt { get; set; }
    public DateTimeOffset? DisabledAt { get; set; }
}
