using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Photos;

namespace SnackPedidos.Api.Configuration;

/// <summary>Configuración obligatoria. Si falta algo, la API no arranca y dice exactamente qué.</summary>
public sealed record ApiSettings(
    string AppConnection, string[] AllowedOrigins, AccessKeys Keys, PhotoStorageSettings Photos, string? ClientIpHeader)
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

        var keys = AccessKeys.Read(name => configuration[name], problems);
        var photos = PhotoStorageSettings.Read(configuration, problems);
        var clientIpHeader = configuration["App:ClientIpHeader"] is { Length: > 0 } header ? header : null;

        return problems.Count == 0
            ? new ApiSettings(connection!, origins, keys!, photos!, clientIpHeader)
            : throw new InvalidOperationException(
                "La API no puede arrancar:" + Environment.NewLine + string.Join(Environment.NewLine, problems.Select(problem => $"- {problem}")));
    }

    private static bool IsOrigin(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var address) && address.GetLeftPart(UriPartial.Authority) == value;
}
