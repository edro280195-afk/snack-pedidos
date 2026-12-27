using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

public sealed class Purchase : BusinessEntity
{
    public Guid? SupplierId { get; set; }
    public decimal Total { get; set; }

    /// <summary>La salida de efectivo, si se pagó con dinero de la caja.</summary>
    public Guid? CashMovementId { get; set; }

    public Guid StaffMemberId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
