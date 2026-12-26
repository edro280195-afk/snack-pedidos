using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

/// <summary>Aviso calculado por la app. No cambia nada hasta que una persona responde.</summary>
public sealed class StockAlert : BusinessEntity
{
    public Guid SupplyId { get; set; }
    public StockAlertLevel Level { get; set; }
    public decimal Estimated { get; set; }
    public StockAlertState State { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid? ResolvedBy { get; set; }
    public DateTimeOffset? ResolvedAt { get; set; }
}
