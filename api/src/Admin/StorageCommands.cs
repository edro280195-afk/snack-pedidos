using Microsoft.Extensions.Configuration;
using SnackPedidos.Infrastructure.Photos;

namespace SnackPedidos.Admin;

/// <summary>Espacios de fotos: el de Docker en esta computadora o los de Cloudflare R2.</summary>
internal static class StorageCommands
{
    private const string NeonPrefix = "Neon:";
    private const string LocalApp = "http://localhost:4200";

    /// <summary>Coinciden con compose.yaml y solo sirven en esta computadora.</summary>
    public static readonly PhotoStorageSettings Local = new(
        "http://127.0.0.1:9100", "solo_local", "solo_local_fotos", "subidas", "fotos", "http://127.0.0.1:9100/fotos");

    /// <summary>Lee las llaves de Cloudflare de un archivo que nunca se sube, igual que la conexión de Neon.</summary>
    public static void Configure(string file)
    {
        var problems = new List<string>();
        if (PhotoStorageSettings.Read(PhotoStorageSettings.ParseFile(File.ReadAllText(file)), problems) is not { } settings)
        {
            throw new InvalidOperationException(string.Join(Environment.NewLine, problems));
        }

        var secrets = LocalSecrets.Load();
        foreach (var (name, value) in settings.ToValues())
        {
            secrets[NeonPrefix + name] = value;
        }

        var local = DatabaseCommands.UsesLocalDatabase(secrets);
        if (!local)
        {
            DatabaseCommands.UseStorage(settings.ToValues(), secrets);
        }

        secrets.Save();
        Console.WriteLine(local
            ? "Listo. Las llaves quedaron guardadas y se usarán cuando uses Neon: database configure --from ../docs/bd.txt"
            : "Listo. Las llaves quedaron en los secretos locales. Sigue: storage prepare --app <dirección de la app>");
    }

    /// <summary>Vacías mientras no se hayan configurado: así la API dice cuáles faltan en vez de usar las locales.</summary>
    public static IReadOnlyDictionary<string, string?> StoredForNeon(LocalSecrets secrets) =>
        PhotoStorageSettings.Names.ToDictionary(name => name, name => secrets[NeonPrefix + name]);

    public static async Task PrepareAsync(IConfiguration configuration, CommandOptions options, CancellationToken cancellationToken)
    {
        var problems = new List<string>();
        if (PhotoStorageSettings.Read(configuration, problems) is not { } settings)
        {
            throw new InvalidOperationException(string.Join(Environment.NewLine, problems));
        }

        var app = options.Optional("--app") ?? (settings.IsLocal
            ? LocalApp
            : throw new InvalidOperationException("falta --app: la dirección de la app del negocio, https://negocio.ejemplo.com"));
        await PhotoStorageSetup.PrepareAsync(
            settings, app.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries), cancellationToken);
        Console.WriteLine("Espacios de fotos listos.");
        if (!settings.IsLocal)
        {
            Console.WriteLine($"En Cloudflare falta conectar tu dominio al espacio público \"{settings.PhotosBucket}\".");
        }
    }
}
