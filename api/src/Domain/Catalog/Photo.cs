using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Catalog;

public sealed class Photo : BusinessEntity
{
    public PhotoStatus Status { get; set; }
    public string? ContentHash { get; set; }
    public string? DominantColor { get; set; }
    public int? Width { get; set; }
    public int? Height { get; set; }
    public string? RejectReason { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
