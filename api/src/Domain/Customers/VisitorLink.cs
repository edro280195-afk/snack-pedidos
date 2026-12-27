using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Customers;

/// <summary>Código de un solo uso que une la página guardada en iPhone con el visitante de Safari.</summary>
public sealed class VisitorLink : BusinessEntity
{
    public Guid VisitorId { get; set; }
    public required string CodeHash { get; set; }

    /// <summary>La credencial del visitante, cifrada. Se borra al usar el código.</summary>
    public string? SealedToken { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? UsedAt { get; set; }
}
