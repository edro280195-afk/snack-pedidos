using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Customers;

public sealed class OrderFollower : BusinessEntity
{
    public Guid OrderId { get; set; }
    public Guid VisitorId { get; set; }
}
