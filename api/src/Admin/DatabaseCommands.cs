using Microsoft.Extensions.Configuration;
using Npgsql;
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
        Save(secrets, migrations, app);
        Console.WriteLine("Listo. La conexión de Neon quedó en los secretos locales. Sigue: database prepare");
    }

    public static void ConfigureLocal()
    {
        // Contraseñas solo para la base de Docker en esta computadora. Deben coincidir con compose.yaml.
        var migrations = new NpgsqlConnectionStringBuilder
        {
            Host = "localhost",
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
        Save(LocalSecrets.Load(), migrations.ConnectionString, app.ConnectionString);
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

    private static void Save(LocalSecrets secrets, string migrations, string app)
    {
        secrets[MigrationsKey] = migrations;
        secrets[AppKey] = app;
        secrets.Save();
    }
}
