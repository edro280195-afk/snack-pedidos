using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

public sealed class Supplier : BusinessEntity
{
    public required string Name { get; set; }
    public string? ContactName { get; set; }
    public string? Phone { get; set; }

    /// <summary>Días que visita. 0 es domingo y 6 es sábado.</summary>
    public int[] VisitDays { get; set; } = [];

    public bool Active { get; set; } = true;
}
