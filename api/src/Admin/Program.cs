using Microsoft.Extensions.Configuration;
using SnackPedidos.Admin;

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
        default:
            Console.WriteLine(
                """
                Comandos:
                  database configure --from <archivo>   Guarda la conexión de Neon en los secretos locales
                  database configure --local            Usa la base local de Docker
                  database prepare                      Aplica migraciones y activa el rol app_runtime
                  database check                        Revisa que la base esté lista y aislada
                """);
            return args.Length == 0 ? 0 : 2;
    }
}
catch (Exception exception) when (exception is InvalidOperationException or IOException or Npgsql.NpgsqlException)
{
    Console.Error.WriteLine($"No se pudo: {exception.Message}");
    return 1;
}
