using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Sales;

/// <summary>Día de venta: empieza al abrir caja y termina con el corte, sin importar la medianoche.</summary>
public sealed class SalesDay : BusinessEntity
{
    public DateOnly LabelDate { get; set; }
    public int Sequence { get; set; } = 1;
    public DateTimeOffset OpenedAt { get; set; }
    public Guid OpenedBy { get; set; }

    /// <summary>Tableta desde donde se abrió.</summary>
    public Guid OpenedDeviceId { get; set; }

    /// <summary>Quien abrió había entrado con su PIN o contraseña en esa tableta. Falso si se abrió sin internet.</summary>
    public bool OpenedSignedIn { get; set; }

    public decimal OpeningCash { get; set; }
    public DateTimeOffset? ClosedAt { get; set; }
    public Guid? ClosedBy { get; set; }
    public Guid? ClosedDeviceId { get; set; }
    public bool? ClosedSignedIn { get; set; }
    public decimal? ExpectedCash { get; set; }
    public decimal? CountedCash { get; set; }
    public decimal? ExpectedCard { get; set; }
    public decimal? CountedCard { get; set; }
    public decimal? ExpectedTransfer { get; set; }
    public decimal? CountedTransfer { get; set; }
    public string? DifferenceReason { get; set; }
    public decimal? LeftForNext { get; set; }
    public bool IsPractice { get; set; }
}
