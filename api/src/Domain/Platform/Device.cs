using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Platform;

public sealed class Device : BusinessEntity
{
    public required string Name { get; set; }
    public DeviceRole Role { get; set; }

    /// <summary>
    /// Solo en un mostrador. Sin internet no sabe qué números dan los demás, así que los suyos llevan su letra: "B12".
    /// </summary>
    public string? Letter { get; set; }

    public required string TokenHash { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? LastSeenAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }

    /// <summary>
    /// Solo en un mostrador con la app instalada y sus avisos encendidos. Con esto se le llama aunque esté dormido.
    /// </summary>
    public string? AlertToken { get; set; }
}
