namespace SnackPedidos.Infrastructure.Photos;

/// <summary>
/// Dónde vive cada archivo. La ruta la arma siempre el servidor a partir del negocio de la credencial. Cada foto nueva
/// tiene su propio nombre, así que se puede guardar un año en el navegador sin que nadie vea la anterior.
/// </summary>
public static class PhotoFiles
{
    public const string PublishedType = "image/webp";

    /// <summary>Miniatura de cocina y abiertos, tarjeta del mostrador y tarjeta en pantallas de alta definición.</summary>
    public static readonly IReadOnlyList<int> Sizes = [160, 320, 640];

    public static string Folder(Guid businessId) => $"b/{businessId}";

    public static string Upload(Guid businessId, Guid photoId) => $"{Folder(businessId)}/{photoId}";

    /// <summary>De una foto acostada se publica además entera, a lo ancho: sirve de portada.</summary>
    public static readonly IReadOnlyList<int> WideSizes = [640, 1280];

    public static bool IsWide(int width, int height) => width * 2 >= height * 3;

    public static string Square(int size) => $"{size}";

    public static string Wide(int width) => $"wide-{width}";

    public static string Published(Guid businessId, Guid photoId, string size) => $"{Folder(businessId)}/{photoId}-{size}.webp";
}
