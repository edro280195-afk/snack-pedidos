using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Customers;

/// <summary>Código de un solo uso que une la página guardada en iPhone con el visitante de Safari.</summary>
public sealed class VisitorLink : BusinessEntity
{
    public Guid VisitorId { get; set; }
    public required string CodeHash { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? UsedAt { get; set; }
}
