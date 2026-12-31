using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Photos;
using SnackPedidos.Infrastructure.Places;
using SnackPedidos.Infrastructure.Platform;
using SnackPedidos.Infrastructure.Push;

namespace SnackPedidos.Api.Configuration;

/// <summary>Configuración obligatoria. Si falta algo, la API no arranca y dice exactamente qué.</summary>
/// <param name="CustomerUrl">Dirección de la página del cliente, sin diagonal al final.</param>
public sealed record ApiSettings(
    string AppConnection,
    string[] AllowedOrigins,
    string CustomerUrl,
    AccessKeys Keys,
    PhotoStorageSettings Photos,
    PushSettings Push,
    TabletPushSettings? TabletPush,
    PlanTerms Plan,
    Uri PlaceSearch,
    string? ClientIpHeader)
{
    public static ApiSettings Read(IConfiguration configuration)
    {
        var problems = new List<string>();

        var connection = configuration.GetConnectionString("App");
        if (string.IsNullOrWhiteSpace(connection))
        {
            problems.Add("Falta ConnectionStrings__App: la conexión agrupada de la base con el rol app_runtime.");
        }

        var origins = (configuration["App:AllowedOrigins"] ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (origins.Length == 0)
        {
            problems.Add("Falta App__AllowedOrigins: las direcciones de las apps, separadas por comas.");
        }

        foreach (var origin in origins.Where(origin => !IsOrigin(origin)))
        {
            problems.Add($"App__AllowedOrigins tiene una dirección no válida: {origin}. Ejemplo: https://negocio.ejemplo.com");
        }

        var customerUrl = configuration["App:CustomerBaseUrl"];
        if (string.IsNullOrWhiteSpace(customerUrl) || !IsOrigin(customerUrl))
        {
            problems.Add("Falta App__CustomerBaseUrl o no es válida: la dirección de la página del cliente. Ejemplo: https://ejemplo.com");
        }

        var contactUrl = configuration["Push:ContactUrl"];
        if (!Uri.TryCreate(contactUrl, UriKind.Absolute, out var contact)
            || (contact.Scheme != Uri.UriSchemeHttps && contact.Scheme != Uri.UriSchemeMailto))
        {
            problems.Add("Falta Push__ContactUrl o no es válida: la dirección de contacto que exigen los avisos. Ejemplo: https://ejemplo.com");
        }

        var keys = AccessKeys.Read(name => configuration[name], problems);
        var photos = PhotoStorageSettings.Read(configuration, problems);
        var tabletPush = TabletPushSettings.Read(configuration, problems);
        var plan = PlanSettings.Read(configuration, problems);
        var clientIpHeader = configuration["App:ClientIpHeader"] is { Length: > 0 } header ? header : null;

        var placeSearch = PlaceSearchTransport.PublicService;
        if (configuration["Places:SearchUrl"] is { Length: > 0 } searchUrl)
        {
            if (IsOrigin(searchUrl))
            {
                placeSearch = new Uri(searchUrl);
            }
            else
            {
                problems.Add("Places__SearchUrl no es válida: la dirección de tu propio buscador de direcciones. Ejemplo: https://lugares.ejemplo.com");
            }
        }

        return problems.Count == 0
            ? new ApiSettings(connection!, origins, customerUrl!, keys!, photos!, new PushSettings(contactUrl!), tabletPush, plan, placeSearch, clientIpHeader)
            : throw new InvalidOperationException(
                "La API no puede arrancar:" + Environment.NewLine + string.Join(Environment.NewLine, problems.Select(problem => $"- {problem}")));
    }

    private static bool IsOrigin(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var address) && address.GetLeftPart(UriPartial.Authority) == value;
}
