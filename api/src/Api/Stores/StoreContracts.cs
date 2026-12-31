using SnackPedidos.Api.Schedules;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Common;

namespace SnackPedidos.Api.Stores;

/// <summary>Una tienda en la lista. Es todo lo que cualquiera puede saber de ella sin entrar a su página.</summary>
/// <param name="Attending">Tiene la caja abierta: hay alguien. Junto con su horario dice si está abierta.</param>
/// <param name="Upcoming">Lo que falta por abrir. Vacío si no puso su horario.</param>
/// <param name="Highlights">Hasta tres antojos, primero los que tienen foto.</param>
/// <param name="CoverId">Su foto de portada, si puso una.</param>
/// <param name="FromPrice">Lo más barato que tiene ahora. Vacío si no hay nada.</param>
/// <param name="TakesOrders">Se le puede pedir desde la app y pasar a recoger.</param>
public sealed record StoreCard(
    string Slug,
    string Name,
    Guid? LogoId,
    string PhotosUrl,
    string Address,
    string State,
    string City,
    decimal Latitude,
    decimal Longitude,
    string Timezone,
    bool Attending,
    IReadOnlyList<OpeningView> Upcoming,
    IReadOnlyList<StoreHighlight> Highlights,
    Guid? CoverId,
    decimal? FromPrice,
    bool TakesOrders);

/// <param name="ArtKey">Dibujo de su categoría, para cuando no hay foto.</param>
public sealed record StoreHighlight(string Name, Guid? PhotoId, string? PhotoColor, string ArtKey);

/// <summary>La página de una tienda, con su menú. Trae solo lo que hay ahora.</summary>
/// <param name="Receiving">Puede recibir un pedido en este momento: está en horario y hay alguien viendo el mostrador, o se le puede llamar.</param>
public sealed record StorePage(StoreCard Store, string? Phone, bool Receiving, CatalogView Menu);

/// <summary>El alrededor de una persona: donde está o la dirección que escribió. Nunca se busca en todo el país.</summary>
public sealed record StoreZone(double? Latitude, double? Longitude)
{
    /// <summary>Lo que alguien va por un antojo: cubre su ciudad.</summary>
    public const double RadiusKm = 25;

    /// <summary>A un kilómetro más o menos: alcanza para saber cuál queda más cerca, y no dice en qué casa está.</summary>
    public const int Decimals = 2;

    public bool IsValid => Latitude is >= -90 and <= 90 && Longitude is >= -180 and <= 180;

    public double DistanceTo(decimal latitude, decimal longitude) =>
        MapPoints.DistanceKm(
            Math.Round(Latitude.GetValueOrDefault(), Decimals), Math.Round(Longitude.GetValueOrDefault(), Decimals), (double)latitude, (double)longitude);
}

/// <summary>Un pedazo de las tiendas de una zona. Van primero las que tienen a alguien atendiendo y luego las más cercanas.</summary>
/// <param name="Total">Cuántas coinciden, para saber si faltan.</param>
/// <param name="InZone">Cuántas hay en la zona sin importar lo que se busque. Cero es que todavía no llegamos ahí.</param>
/// <param name="City">La de la tienda más cercana. Vacía si no hay ninguna.</param>
/// <param name="Cravings">Los antojos que se consiguen en la zona.</param>
public sealed record StoreList(IReadOnlyList<FoundStore> Stores, int Total, int InZone, string? City, IReadOnlyList<string> Cravings);

/// <param name="Matches">Los antojos que coinciden con lo que buscó.</param>
public sealed record FoundStore(StoreCard Store, IReadOnlyList<string> Matches);

/// <summary>Una tienda en el mapa.</summary>
public sealed record StorePin(string Slug, string Name, decimal Latitude, decimal Longitude, bool Attending);

/// <summary>Los datos que pone el dueño.</summary>
public sealed record StorefrontData(
    bool Listed, string Address, string State, string City, decimal? Latitude, decimal? Longitude, string? Phone, Guid? CoverId = null,
    bool TakesOrders = false);

/// <summary>Un celular del que la tienda ya no recibe pedidos.</summary>
/// <param name="Name">El nombre que dio cuando no pasó por su pedido.</param>
public sealed record BlockedCustomer(Guid Id, string? Name, DateTimeOffset BlockedAt, string BlockedBy);

/// <param name="Store">Vacío si todavía no lo ha llenado.</param>
/// <param name="Visibility">Si la gente la ve ahora, o por qué no.</param>
/// <param name="Path">Su página en Antojo Listo.</param>
/// <param name="States">Entre los que puede elegir.</param>
/// <param name="PhotosUrl">Carpeta de sus fotos, para enseñarle su portada.</param>
public sealed record StorefrontView(StorefrontData? Store, StoreVisibility Visibility, string Path, IReadOnlyList<string> States, string PhotosUrl);

public enum StoreVisibility
{
    Visible,

    /// <summary>El dueño no lo ha encendido.</summary>
    Off,

    /// <summary>Sigue practicando: lo que hay en su menú todavía no es de verdad.</summary>
    Practice,

    /// <summary>Su plan está en pausa.</summary>
    Paused,
}
