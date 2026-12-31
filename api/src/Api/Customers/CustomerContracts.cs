using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Api.Customers;

/// <summary>Lo que ve un cliente en su celular. Nunca trae nombres ni datos de otros pedidos: solo cuántos van antes.</summary>
/// <param name="Order">Vacío mientras la tienda no acepte lo que se mandó desde la app.</param>
/// <param name="Pickup">Lo que se mandó desde la app, mientras no sea un pedido.</param>
/// <param name="Notices">Verdadero si a este cliente le va a llegar el aviso de este pedido.</param>
/// <param name="Menu">Para pedir algo más. Vacío si no se puede, o si el celular ya tiene esta versión.</param>
/// <param name="MenuRevision">Versión del menú. El celular la regresa para no bajarlo dos veces.</param>
public sealed record OrderPage(
    DateTimeOffset ServerTime,
    StoreView Store,
    OrderPageView? Order,
    PickupPageView? Pickup,
    bool Notices,
    bool CanAddMore,
    long MenuRevision,
    CatalogView? Menu);

/// <param name="PushKey">Llave pública con la que esta tienda firma sus avisos. Cada tienda tiene la suya.</param>
/// <param name="Place">Dónde se recoge. Solo en lo que se pidió desde la app: los demás ya están ahí.</param>
public sealed record StoreView(string Name, string PhotosUrl, string PushKey, StorePlace? Place);

public sealed record StorePlace(string Address, string City, string State, decimal Latitude, decimal Longitude, string? Phone);

/// <param name="RejectReason">Lo que contestó la tienda si no pudo.</param>
public sealed record PickupPageView(
    PickupStatus Status,
    string? CustomerName,
    DateTimeOffset ExpiresAt,
    string? RejectReason,
    decimal Total,
    IReadOnlyList<OrderPageItem> Items);

/// <param name="Ahead">Pedidos que van antes. Solo cuenta mientras se prepara.</param>
/// <param name="PromisedAt">A qué hora dijo la tienda que estaría. Solo en lo que se pidió desde la app.</param>
/// <param name="Balance">Positivo: lo paga al recoger. Negativo: se lo devuelven.</param>
public sealed record OrderPageView(
    int Folio,
    string? FolioLetter,
    OrderStatus Status,
    int Ahead,
    bool Started,
    DateTimeOffset? ReadyAt,
    DateTimeOffset? PromisedAt,
    decimal Total,
    decimal Balance,
    IReadOnlyList<OrderPageItem> Items);

/// <param name="ArtKey">Dibujo de su categoría, para cuando no hay foto.</param>
public sealed record OrderPageItem(
    Guid Id,
    string Name,
    Guid? PhotoId,
    string? PhotoColor,
    string ArtKey,
    decimal UnitPrice,
    RequestState RequestState,
    string? RejectReason,
    IReadOnlyList<OrderPageOption> Options);

public sealed record OrderPageOption(string Name, OptionGroupKind Kind);

/// <param name="RequestId">Lo pone el celular: si se corta la señal y lo repite, no se pide dos veces.</param>
public sealed record AddMoreRequest(Guid RequestId, Guid ProductId, IReadOnlyList<Guid> OptionIds);

/// <param name="RequestId">Lo pone el celular: si se corta la señal y lo repite, no se pide dos veces.</param>
/// <param name="Total">Lo que se le enseñó. Si ya no es, se le avisa antes de mandarlo.</param>
public sealed record PlacePickupRequest(Guid RequestId, string? CustomerName, string? Phone, IReadOnlyList<PickupItem> Items, decimal Total);

public sealed record PickupItem(Guid ProductId, IReadOnlyList<Guid> OptionIds);

/// <param name="Token">El enlace de siempre: abre lo que se mandó y después el pedido.</param>
public sealed record PlacedPickup(string Token);

public sealed record SubscribeRequest(string Endpoint, SubscriptionKeys Keys);

public sealed record SubscriptionKeys(string P256dh, string Auth);

public sealed record InstallCode(string Code);

public sealed record UseInstallCode(string Code);

public sealed record LatestOrder(string Token);

/// <summary>Con qué nombre e icono se guarda la página en la pantalla de inicio.</summary>
public sealed record StoreManifest(
    string Name,
    string ShortName,
    string Id,
    string StartUrl,
    string Scope,
    string Display,
    string BackgroundColor,
    string ThemeColor,
    string Lang,
    IReadOnlyList<ManifestIcon> Icons);

public sealed record ManifestIcon(string Src, string Sizes, string Type, string Purpose = "any");
