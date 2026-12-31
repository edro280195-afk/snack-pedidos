using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

/// <summary>
/// Lo que la tienda decidió enseñarle a cualquier persona en Antojo Listo. Mientras no lo encienda, no aparece.
/// </summary>
public sealed class Storefront : BusinessEntity
{
    public bool Listed { get; set; }
    /// <summary>Recibe pedidos por la app para pasar a recogerlos.</summary>
    public bool TakesOrders { get; set; }

    public required string Address { get; set; }
    public required string State { get; set; }
    public required string City { get; set; }
    public decimal Latitude { get; set; }
    public decimal Longitude { get; set; }

    /// <summary>Solo si el dueño quiere que le llamen.</summary>
    public string? Phone { get; set; }

    /// <summary>Foto acostada que encabeza su página. Sin ella se arma una vitrina con sus productos.</summary>
    public Guid? CoverId { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}
