namespace SnackPedidos.Infrastructure.Places;

/// <summary>
/// La salida a internet del buscador de direcciones: un Photon, que usa los mapas libres de OpenStreetMap. Si el
/// servicio público se queda corto, se cambia la dirección por uno propio sin tocar las apps.
/// </summary>
public sealed class PlaceSearchTransport(HttpMessageHandler handler, Uri address) : IDisposable
{
    public static readonly Uri PublicService = new("https://photon.komoot.io");

    public PlaceSearchTransport(Uri address)
        : this(
            new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false, PooledConnectionLifetime = TimeSpan.FromMinutes(10) },
            address)
    {
    }

    public HttpClient Client { get; } = new(handler)
    {
        BaseAddress = address,
        Timeout = TimeSpan.FromSeconds(6),
        MaxResponseContentBufferSize = 1024 * 1024,
        DefaultRequestHeaders = { { "User-Agent", "address-search/1.0" } },
    };

    public void Dispose() => Client.Dispose();
}
