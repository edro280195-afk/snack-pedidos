using System.Security.Cryptography;
using Microsoft.Extensions.Configuration;
using Npgsql;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Admin;

/// <summary>Nada de lo que se escribe en pantalla incluye servidor, usuario ni contraseña.</summary>
internal static class DatabaseCommands
{
    private const string AppKey = "ConnectionStrings:App";
    private const string MigrationsKey = "ConnectionStrings:Migrations";

    // Se guarda aparte: volver a Neon después de usar la base local no debe cambiar la contraseña que ya usa Render.
    private const string NeonAppPasswordKey = "Neon:AppPassword";

    public static void ConfigureFromNeon(string file)
    {
        var secrets = LocalSecrets.Load();
        var (migrations, app) = NeonConnection.Parse(File.ReadAllText(file), secrets[NeonAppPasswordKey]);
        secrets[NeonAppPasswordKey] = new NpgsqlConnectionStringBuilder(app).Password;
        UseKeysOf("Neon", secrets);
        UseStorage(StorageCommands.StoredForNeon(secrets), secrets);
        Save(secrets, migrations, app);
        Console.WriteLine("Listo. La conexión de Neon quedó en los secretos locales. Sigue: database prepare");
    }

    public static void ConfigureLocal()
    {
        // Contraseñas solo para la base de Docker en esta computadora. Deben coincidir con compose.yaml.
        var migrations = new NpgsqlConnectionStringBuilder
        {
            // Con "localhost" Windows prueba primero IPv6, donde Docker no escucha, y cada conexión nueva tarda 2 segundos.
            Host = "127.0.0.1",
            Port = 5433,
            Database = "antojo_listo",
            Username = "postgres",
            Password = "solo_local",
        };
        var app = new NpgsqlConnectionStringBuilder(migrations.ConnectionString)
        {
            Username = RowSecurity.RuntimeRole,
            Password = "solo_local_app",
        };
        var secrets = LocalSecrets.Load();
        UseKeysOf("Local", secrets);
        UseStorage(StorageCommands.Local.ToValues(), secrets);
        Save(secrets, migrations.ConnectionString, app.ConnectionString);
        Console.WriteLine("Listo. Se usará la base local de Docker. Sigue: database prepare");
    }

    public static async Task PrepareAsync(IConfiguration configuration, CancellationToken cancellationToken)
    {
        var app = Required(configuration, "App");
        await DatabaseSetup.PrepareAsync(Required(configuration, "Migrations"), app, cancellationToken);
        Console.WriteLine("Migraciones aplicadas y rol app_runtime activo.");

        if (!await CheckAsync(configuration, cancellationToken))
        {
            throw new InvalidOperationException("la base no pasó la revisión.");
        }
    }

    public static async Task<bool> CheckAsync(IConfiguration configuration, CancellationToken cancellationToken)
    {
        var state = await new DatabaseProbe(Required(configuration, "App")).CheckAsync(cancellationToken);
        Console.WriteLine(state switch
        {
            DatabaseState.Ready => "La base está lista y el rol de la app no puede saltarse el aislamiento.",
            DatabaseState.NotPrepared => "Faltan migraciones. Ejecuta: database prepare",
            DatabaseState.UnsafeRole => "ConnectionStrings:App usa un rol que se salta el aislamiento.",
            _ => "La base no responde.",
        });
        return state == DatabaseState.Ready;
    }

    private static string Required(IConfiguration configuration, string name) =>
        configuration.GetConnectionString(name) is { Length: > 0 } value
            ? value
            : throw new InvalidOperationException($"falta ConnectionStrings:{name}. Ejecuta: database configure");

    /// <summary>
    /// Cada base tiene sus llaves y se crean una sola vez. Cambiarlas cerraría todas las sesiones, invalidaría
    /// los PIN y dejaría ilegibles las llaves de avisos ya guardadas.
    /// </summary>
    private static void UseKeysOf(string database, LocalSecrets secrets)
    {
        foreach (var name in new[] { AccessKeys.SigningName, AccessKeys.PepperName, AccessKeys.EncryptionName })
        {
            var stored = $"{database}:{name}";
            if (string.IsNullOrEmpty(secrets[stored]))
            {
                secrets[stored] = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
            }

            secrets[name] = secrets[stored];
        }
    }

    public static bool UsesLocalDatabase(LocalSecrets secrets) =>
        new NpgsqlConnectionStringBuilder(secrets[AppKey]).Host is null or "127.0.0.1";

    /// <summary>
    /// Las fotos acompañan a su base: con Neon, Cloudflare; con la local, Docker. Guardar en Neon una foto que solo
    /// existe en esta computadora dejaría productos sin imagen en las demás.
    /// </summary>
    public static void UseStorage(IReadOnlyDictionary<string, string?> storage, LocalSecrets secrets)
    {
        foreach (var (name, value) in storage)
        {
            secrets[name] = value;
        }
    }

    private static void Save(LocalSecrets secrets, string migrations, string app)
    {
        secrets[MigrationsKey] = migrations;
        secrets[AppKey] = app;
        secrets.Save();
    }
}
