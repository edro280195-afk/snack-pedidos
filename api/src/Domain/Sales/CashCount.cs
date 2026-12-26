using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Sales;

public sealed class CashCount : BusinessEntity
{
    public Guid SalesDayId { get; set; }
    public CashCountKind Kind { get; set; }
    public int Attempt { get; set; } = 1;
    public decimal Denomination { get; set; }
    public int Quantity { get; set; }
}
