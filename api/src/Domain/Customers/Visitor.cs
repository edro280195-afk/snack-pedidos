using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Customers;

/// <summary>Cliente anónimo de una tienda. La misma persona en dos tiendas son dos visitantes sin relación.</summary>
public sealed class Visitor : BusinessEntity
{
    public required string TokenHash { get; set; }
    public DateTimeOffset LastSeenAt { get; set; }
}
