using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Health;

/// <summary>
/// Impide arrancar con un rol que pueda ver los datos de todos los negocios o con una base atrasada.
/// En Render, un arranque fallido deja funcionando la versión anterior.
/// </summary>
public sealed partial class IsolationGuard(DatabaseProbe probe, ILogger<IsolationGuard> logger) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        switch (await probe.CheckAsync(cancellationToken))
        {
            case DatabaseState.UnsafeRole:
                throw new InvalidOperationException(
                    "La API no puede arrancar: ConnectionStrings__App usa un rol que se salta el aislamiento entre negocios. Usa app_runtime.");
            case DatabaseState.NotPrepared:
                throw new InvalidOperationException(
                    "La API no puede arrancar: a la base le faltan migraciones. Ejecuta: database prepare");
            case DatabaseState.Unreachable:
                // Una caída breve de la base no debe tirar también la API: se recupera sola.
                LogUnreachable(logger);
                break;
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    [LoggerMessage(Level = LogLevel.Error, Message = "La base de datos no responde.")]
    private static partial void LogUnreachable(ILogger logger);
}
