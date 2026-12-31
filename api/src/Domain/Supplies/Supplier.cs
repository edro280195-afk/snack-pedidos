using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

public sealed class Supplier : BusinessEntity
{
    public required string Name { get; set; }
    public SupplierKind Kind { get; set; }
    public string? ContactName { get; set; }
    public string? Phone { get; set; }

    /// <summary>Sucursal o dirección, para abrirla en el mapa.</summary>
    public string? Address { get; set; }

    /// <summary>Dónde queda exactamente. Los dos o ninguno.</summary>
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }

    /// <summary>Lo que convenga recordar: número de socio, horario o compra mínima.</summary>
    public string? Note { get; set; }

    /// <summary>Días que visita o, si es una tienda, días que se acostumbra ir. 0 es domingo y 6 es sábado.</summary>
    public int[] VisitDays { get; set; } = [];

    public bool Active { get; set; } = true;
}
