using Microsoft.Extensions.Configuration;

namespace SnackPedidos.Infrastructure.Photos;

/// <param name="Endpoint">En Cloudflare: https://(cuenta).r2.cloudflarestorage.com</param>
/// <param name="UploadsBucket">Privado. Aquí cae lo que manda el celular, antes de revisarlo.</param>
/// <param name="PhotosBucket">Público. Solo recibe fotos que la API ya revisó y volvió a generar.</param>
/// <param name="PublicBaseUrl">Dirección con la que el navegador pide las fotos, sin diagonal al final.</param>
public sealed record PhotoStorageSettings(
    string Endpoint, string AccessKeyId, string SecretAccessKey, string UploadsBucket, string PhotosBucket, string PublicBaseUrl)
{
    public const string EndpointName = "R2:Endpoint";
    public const string AccessKeyIdName = "R2:AccessKeyId";
    public const string SecretAccessKeyName = "R2:SecretAccessKey";
    public const string UploadsBucketName = "R2:UploadsBucket";
    public const string PhotosBucketName = "R2:PhotosBucket";
    public const string PublicBaseUrlName = "R2:PublicBaseUrl";

    public static readonly IReadOnlyList<string> Names =
        [EndpointName, AccessKeyIdName, SecretAccessKeyName, UploadsBucketName, PhotosBucketName, PublicBaseUrlName];

    /// <summary>El almacén de Docker en esta computadora no usa https; cualquier otro sí debe usarlo.</summary>
    public bool IsLocal => new Uri(Endpoint).IsLoopback;

    public IReadOnlyDictionary<string, string?> ToValues() => new Dictionary<string, string?>
    {
        [EndpointName] = Endpoint,
        [AccessKeyIdName] = AccessKeyId,
        [SecretAccessKeyName] = SecretAccessKey,
        [UploadsBucketName] = UploadsBucket,
        [PhotosBucketName] = PhotosBucket,
        [PublicBaseUrlName] = PublicBaseUrl,
    };

    /// <summary>Un renglón por dato, con el mismo nombre que en Render: "R2__AccessKeyId=…".</summary>
    public static IConfiguration ParseFile(string text) => new ConfigurationBuilder()
        .AddInMemoryCollection(text.Split('\n')
            .Select(line => line.Split('=', 2, StringSplitOptions.TrimEntries))
            .Where(parts => parts.Length == 2)
            .GroupBy(parts => parts[0].Replace("__", ":", StringComparison.Ordinal))
            .ToDictionary(group => group.Key, group => (string?)group.Last()[1]))
        .Build();

    public static PhotoStorageSettings? Read(IConfiguration configuration, ICollection<string> problems)
    {
        var before = problems.Count;
        var settings = new PhotoStorageSettings(
            Address(EndpointName, "la dirección de Cloudflare R2, https://(cuenta).r2.cloudflarestorage.com"),
            Text(AccessKeyIdName, "la llave de acceso de R2"),
            Text(SecretAccessKeyName, "la llave secreta de R2"),
            Text(UploadsBucketName, "el nombre del espacio privado"),
            Text(PhotosBucketName, "el nombre del espacio público"),
            Address(PublicBaseUrlName, "la dirección pública de las fotos"));
        if (settings.UploadsBucket.Length > 0 && settings.UploadsBucket == settings.PhotosBucket)
        {
            problems.Add("R2__UploadsBucket y R2__PhotosBucket deben ser distintos: uno es privado y el otro público.");
        }

        return problems.Count == before ? settings : null;

        string Text(string name, string meaning)
        {
            var value = configuration[name]?.Trim();
            if (string.IsNullOrEmpty(value))
            {
                problems.Add($"Falta {name.Replace(":", "__", StringComparison.Ordinal)}: {meaning}.");
            }

            return value ?? string.Empty;
        }

        string Address(string name, string meaning)
        {
            var value = Text(name, meaning);
            if (value.Length > 0
                && !(Uri.TryCreate(value, UriKind.Absolute, out var address)
                    && (address.Scheme == Uri.UriSchemeHttps || (address.Scheme == Uri.UriSchemeHttp && address.IsLoopback))
                    && !value.EndsWith('/')))
            {
                problems.Add($"{name.Replace(":", "__", StringComparison.Ordinal)} no es válida: debe ser https y sin diagonal al final.");
            }

            return value;
        }
    }
}
