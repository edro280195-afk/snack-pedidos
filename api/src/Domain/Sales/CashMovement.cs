using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Sales;

public sealed class CashMovement : BusinessEntity
{
    public Guid SalesDayId { get; set; }
    public CashMovementKind Kind { get; set; }
    public required string Reason { get; set; }
    public decimal Amount { get; set; }

    /// <summary>A quién se le pagó, o la tienda a donde se fue a comprar.</summary>
    public Guid? SupplierId { get; set; }

    /// <summary>Salió para comprar y todavía no se sabía qué. Sus cuentas quedan en <see cref="CashSettlement"/>.</summary>
    public bool NeedsPurchase { get; set; }

    public Guid StaffMemberId { get; set; }
    public Guid DeviceId { get; set; }

    /// <summary>La persona había entrado con su PIN o contraseña en esa tableta.</summary>
    public bool SignedIn { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
