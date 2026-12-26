using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Sales;

/// <summary>Historial del pedido: quién hizo qué y a qué hora.</summary>
public sealed class OrderEvent : BusinessEntity
{
    public Guid OrderId { get; set; }
    public required string Type { get; set; }
    public required string Summary { get; set; }
    public Guid? StaffMemberId { get; set; }
    public Guid? DeviceId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
