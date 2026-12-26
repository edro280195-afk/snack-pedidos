using System.Text;
using Amazon.Runtime;
using Microsoft.Extensions.Configuration;
using SnackPedidos.Admin;
using SnackPedidos.Infrastructure.Platform;

// Sin esto, Windows cambia los acentos al guardar la salida en un archivo.
Console.OutputEncoding = Encoding.UTF8;

using var cancellation = new CancellationTokenSource();
Console.CancelKeyPress += (_, pressed) =>
{
    pressed.Cancel = true;
    cancellation.Cancel();
};

var configuration = new ConfigurationBuilder()
    .AddUserSecrets<Program>(optional: true)
    .AddEnvironmentVariables()
    .Build();

try
{
    switch (args)
    {
        case ["database", "configure", "--from", var file]:
            DatabaseCommands.ConfigureFromNeon(file);
            return 0;
        case ["database", "configure", "--local"]:
            DatabaseCommands.ConfigureLocal();
            return 0;
        case ["database", "prepare"]:
            await DatabaseCommands.PrepareAsync(configuration, cancellation.Token);
            return 0;
        case ["database", "check"]:
            return await DatabaseCommands.CheckAsync(configuration, cancellation.Token) ? 0 : 1;
        case ["storage", "configure", "--from", var file]:
            StorageCommands.Configure(file);
            return 0;
        case ["storage", "prepare", .. var rest]:
            await StorageCommands.PrepareAsync(configuration, CommandOptions.Read(rest, "--app"), cancellation.Token);
            return 0;
        case ["platform", "create-admin", .. var rest]:
            await PlatformCommands.CreateAdminAsync(configuration, CommandOptions.Read(rest, "--username"), cancellation.Token);
            return 0;
        case ["business", "create", .. var rest]:
            await PlatformCommands.CreateBusinessAsync(
                configuration,
                CommandOptions.Read(rest, "--name", "--slug", "--timezone", "--owner", "--owner-name", "--template"),
                cancellation.Token);
            return 0;
        case ["business", "status", .. var rest]:
            await PlatformCommands.ShowStatusAsync(configuration, CommandOptions.Read(rest, "--slug"), cancellation.Token);
            return 0;
        case ["business", "reset-owner", .. var rest]:
            await PlatformCommands.ResetOwnerAsync(configuration, CommandOptions.Read(rest, "--slug", "--owner", "--app"), cancellation.Token);
            return 0;
        case ["plan", "pay", .. var rest]:
            await PlatformCommands.PayPlanAsync(configuration, CommandOptions.Read(rest, "--slug", "--until"), cancellation.Token);
            return 0;
        default:
            Console.WriteLine(
                """
                Comandos:
                  database configure --from <archivo>   Guarda la conexión de Neon en los secretos locales
                  database configure --local            Usa la base local de Docker
                  database prepare                      Aplica migraciones y activa el rol app_runtime
                  database check                        Revisa que la base esté lista y aislada

                  storage configure --from <archivo>    Lee las llaves de Cloudflare R2 y las guarda en los secretos locales
                  storage prepare [--app <direcciones>] Crea los espacios de fotos y permite subir desde la app

                  platform create-admin --username <usuario>
                  business create --name <nombre> --slug <enlace> --timezone <zona> --owner <usuario> [--owner-name <nombre>] [--template snack]
                  business status --slug <enlace>
                  business reset-owner --slug <enlace> --owner <usuario> --app <dirección de la app>
                  plan pay --slug <enlace> --until <aaaa-mm-dd>
                """);
            return args.Length == 0 ? 0 : 2;
    }
}
catch (Exception exception) when (exception is InvalidOperationException or PlatformException or IOException or Npgsql.NpgsqlException or AmazonServiceException)
{
    Console.Error.WriteLine($"No se pudo: {exception.Message}");
    return 1;
}
