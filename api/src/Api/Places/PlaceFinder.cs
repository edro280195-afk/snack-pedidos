using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Caching.Memory;
using SnackPedidos.Domain.Common;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Places;

namespace SnackPedidos.Api.Places;

/// <summary>Un lugar que encontró el buscador. Acerca el mapa; el punto exacto lo deja una persona.</summary>
/// <param name="Title">Cómo se llama: el comercio, la calle o la colonia.</param>
/// <param name="Detail">Dónde está, para distinguirlo de otro que se llame igual.</param>
/// <param name="Address">Para llenar la dirección. Vacía si solo se sabe la ciudad.</param>
/// <param name="City">Nula si el mapa no la dice.</param>
/// <param name="State">Uno de los 32, o nulo.</param>
public sealed record PlaceView(
    string Title, string Detail, string Address, string? City, string? State, decimal Latitude, decimal Longitude, PlaceKind Kind);

public enum PlaceKind
{
    /// <summary>Un número o un comercio.</summary>
    Spot,

    Street,

    /// <summary>Una colonia, una ciudad o algo más grande.</summary>
    Area,
}

/// <summary>Lo que busca un cliente.</summary>
/// <param name="Latitude">Más o menos dónde buscaba antes, para que salga primero lo de su ciudad. Puede faltar.</param>
public sealed record CustomerSearch(string? Text, double? Latitude, double? Longitude);

/// <summary>Busca direcciones de México. Lo que ya se preguntó se recuerda un día, para no cansar al servicio.</summary>
public sealed class PlaceFinder(PlaceSearchTransport transport, ILogger<PlaceFinder> logger) : IDisposable
{
    private const int MaxResults = 6;
    private const int AskedAtOnce = 4;
    private const double NearKm = 50;
    private const int MaxRemembered = 5000;
    private const string OnlyMexico = "MX";
    private static readonly TimeSpan CacheAge = TimeSpan.FromDays(1);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly SemaphoreSlim _turns = new(AskedAtOnce);

    /// <summary>Aparte y con tope: cualquiera puede buscar, y nadie debe poder llenar la memoria.</summary>
    private readonly MemoryCache _known = new(new MemoryCacheOptions { SizeLimit = MaxRemembered });

    public void Dispose()
    {
        _known.Dispose();
        _turns.Dispose();
    }

    /// <param name="near">Para que salgan primero las de su alrededor.</param>
    /// <returns>Nulo si el buscador no contestó.</returns>
    public async Task<IReadOnlyList<PlaceView>?> SearchAsync(string text, (double Latitude, double Longitude)? near, CancellationToken cancellationToken)
    {
        var words = SearchText.Words(text);
        var bias = near is { } here
            ? Invariant($"&lat={Math.Round(here.Latitude, 1)}&lon={Math.Round(here.Longitude, 1)}&zoom=12&location_bias_scale=0.1")
            : string.Empty;
        var asked = AskAsync($"/api/?limit=10&countrycode={OnlyMexico}&q={Uri.EscapeDataString(text.Trim())}{bias}", cancellationToken);

        // El mapa libre conoce casi todas las calles, pero pocos números: se busca también la calle sola.
        var number = text.Split([' ', ',', '#'], StringSplitOptions.RemoveEmptyEntries).LastOrDefault(IsHouseNumber);
        var street = number is null
            ? null
            : string.Join(' ', text.Split([' ', ',', '#'], StringSplitOptions.RemoveEmptyEntries).Where(word => word != number));
        var streets = street is { Length: > 2 }
            ? AskAsync($"/api/?limit=10&countrycode={OnlyMexico}&layer=street&q={Uri.EscapeDataString(street)}{bias}", cancellationToken)
            : Task.FromResult<IReadOnlyList<Found>?>([]);

        // Con lo cercano adelante, quien escribe "monterrey" solo vería la calle Monterrey de su ciudad.
        var cities = near is not null && number is null
            ? AskAsync($"/api/?limit=1&countrycode={OnlyMexico}&layer=city&q={Uri.EscapeDataString(text.Trim())}", cancellationToken)
            : Task.FromResult<IReadOnlyList<Found>?>([]);
        var (exact, wider) = (await asked, await streets);
        var city = (await cities ?? [])
            .Select(found => Show(found, null))
            .FirstOrDefault(place => place is not null && SearchText.Key(place.Title) == SearchText.Key(text.Trim()));
        if (exact is null && wider is not { Count: > 0 })
        {
            return null;
        }

        var ranked = (exact ?? []).Concat(wider ?? [])
            .Select(found => (Place: Show(found, number), Hits: found.CountWords(words)))
            .Where(found => found.Place is not null)
            .DistinctBy(found => (found.Place!.Title, found.Place.Detail))
            .OrderByDescending(found => found.Hits)
            .ThenByDescending(found => IsNear(found.Place!, near))
            .Select(found => found.Place!)
            .ToList();
        return city is null || ranked.Take(MaxResults).Contains(city)
            ? [.. ranked.Take(MaxResults)]
            : [.. ranked.Take(MaxResults - 1), city];
    }

    private static bool IsNear(PlaceView place, (double Latitude, double Longitude)? from) =>
        from is { } here && MapPoints.DistanceKm(here.Latitude, here.Longitude, (double)place.Latitude, (double)place.Longitude) <= NearKm;

    /// <summary>Qué hay en ese punto, para llenar la ciudad y la calle sin escribirlas.</summary>
    public async Task<PlaceView?> DescribeAsync(decimal latitude, decimal longitude, CancellationToken cancellationToken) =>
        await AskAsync(Invariant($"/reverse?limit=1&lat={Math.Round(latitude, 5)}&lon={Math.Round(longitude, 5)}"), cancellationToken) is [var found, ..]
            ? Show(found, null)
            : null;

    private async Task<IReadOnlyList<Found>?> AskAsync(string path, CancellationToken cancellationToken)
    {
        if (_known.TryGetValue(path, out IReadOnlyList<Found>? known))
        {
            return known;
        }

        await _turns.WaitAsync(cancellationToken);
        try
        {
            using var response = await transport.Client.GetAsync(new Uri(path, UriKind.Relative), cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                PlaceLog.Refused(logger, (int)response.StatusCode);
                return null;
            }

            var answer = await response.Content.ReadFromJsonAsync<Answer>(Json, cancellationToken);
            return _known.Set<IReadOnlyList<Found>>(
                path,
                [.. (answer?.Features ?? []).Where(found => found.IsUsable)],
                new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = CacheAge, Size = 1 });
        }
        catch (Exception error) when (error is HttpRequestException or JsonException
            || (error is TaskCanceledException && !cancellationToken.IsCancellationRequested))
        {
            PlaceLog.Failed(logger, error.GetType().Name);
            return null;
        }
        finally
        {
            _turns.Release();
        }
    }

    private static PlaceView? Show(Found found, string? wantedNumber)
    {
        var about = found.Properties;
        var (longitude, latitude) = (Round(found.Geometry.Coordinates[0]), Round(found.Geometry.Coordinates[1]));
        if (about.CountryCode != OnlyMexico || about.Type == "state" || !MapPoints.IsInMexico(latitude, longitude))
        {
            return null;
        }

        var kind = about.Type switch { "street" => PlaceKind.Street, "house" or "other" => PlaceKind.Spot, _ => PlaceKind.Area };

        // Muchas calles se llaman como un estado: el nombre del lugar solo cuenta si el mapa no dice en cuál está.
        var state = StorefrontRules.States.FirstOrDefault(name => name == (about.State ?? about.Name));
        var city = about.City ?? (about.Type == "city" ? about.Name : null) ?? CityOf(about.County) ?? (state == "Ciudad de México" ? state : null);

        // Si buscaron "Hidalgo 500" y el mapa solo conoce la calle, el número es el que escribieron.
        var street = kind == PlaceKind.Street
            ? Join(" ", about.Name, wantedNumber)
            : Join(" ", about.Street, about.HouseNumber);
        var colony = about.District ?? about.Locality ?? (kind == PlaceKind.Area && about.Name != city ? about.Name : null);
        var title = kind == PlaceKind.Street ? street : about.Name ?? street;
        return title.Length == 0
            ? null
            : new PlaceView(
                Fit(title),
                Fit(Join(", ", street == title ? null : street, colony == title ? null : colony, city == title ? null : city, state == title ? null : state)),
                Fit(Join(", ", street, colony)),
                city is { Length: <= StorefrontRules.MaxCityLength } ? city : null,
                state,
                latitude,
                longitude,
                kind);
    }

    private static string? CityOf(string? county) =>
        county is null || county.StartsWith("Distrito", StringComparison.Ordinal) ? null
        : county.StartsWith("Municipio de ", StringComparison.Ordinal) ? county["Municipio de ".Length..]
        : county;

    private static bool IsHouseNumber(string word) => word.Length <= 6 && char.IsAsciiDigit(word[0]);

    private static string Join(string separator, params string?[] parts) => string.Join(separator, parts.Where(part => !string.IsNullOrWhiteSpace(part)));

    private static string Fit(string text) => text.Length <= StorefrontRules.MaxAddressLength ? text : text[..StorefrontRules.MaxAddressLength];

    private static decimal Round(double degrees) => Math.Round((decimal)degrees, 6);

    private static string Invariant(FormattableString text) => text.ToString(CultureInfo.InvariantCulture);

    private sealed record Answer(IReadOnlyList<Found>? Features);

    private sealed record Found(Spot Geometry, About Properties)
    {
        public bool IsUsable => Geometry is { Coordinates.Length: >= 2 } && Properties is not null;

        /// <summary>Cuántas de las palabras que escribieron vienen en este lugar.</summary>
        public int CountWords(IReadOnlyCollection<string> wanted)
        {
            var mine = SearchText.Words(Join(
                " ", Properties.Name, Properties.Street, Properties.HouseNumber, Properties.District, Properties.Locality, Properties.City, Properties.County, Properties.State));
            return wanted.Count(word => SearchText.Finds(word, mine));
        }
    }

    private sealed record Spot(double[]? Coordinates)
    {
        public double[] Coordinates { get; } = Coordinates ?? [];
    }

    private sealed record About(
        string? Name,
        string? Street,
        [property: JsonPropertyName("housenumber")] string? HouseNumber,
        string? District,
        string? Locality,
        string? City,
        string? County,
        string? State,
        [property: JsonPropertyName("countrycode")] string? CountryCode,
        string? Type);
}

internal static partial class PlaceLog
{
    /// <summary>Lo que se buscó no se escribe: puede ser la casa de alguien.</summary>
    [LoggerMessage(Level = LogLevel.Warning, Message = "El buscador de direcciones respondió {Status}.")]
    public static partial void Refused(ILogger logger, int status);

    [LoggerMessage(Level = LogLevel.Warning, Message = "El buscador de direcciones no contestó: {Reason}.")]
    public static partial void Failed(ILogger logger, string reason);
}
