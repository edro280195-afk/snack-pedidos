using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

public sealed class SupplierSupply : BusinessEntity
{
    public Guid SupplierId { get; set; }
    public Guid SupplyId { get; set; }
    public decimal? LastPrice { get; set; }
}
