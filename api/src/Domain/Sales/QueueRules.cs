namespace SnackPedidos.Domain.Sales;

public static class QueueRules
{
    /// <summary>"Van N antes que tú": pedidos abiertos del mismo día creados antes. Con la misma hora decide el número.</summary>
    public static int CountAhead(CustomerOrder order, IEnumerable<CustomerOrder> dayOrders) =>
        dayOrders.Count(other =>
            other.Id != order.Id
            && other.SalesDayId == order.SalesDayId
            && other.Status == OrderStatus.Open
            && (other.CreatedAt < order.CreatedAt || (other.CreatedAt == order.CreatedAt && other.Folio < order.Folio)));
}
