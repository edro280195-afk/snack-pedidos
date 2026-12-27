using Microsoft.EntityFrameworkCore;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Customers;

/// <summary>
/// Una vez al día borra los nombres de clientes de hace más de 90 días y a quien no ha regresado en ese tiempo. Las
/// ventas se quedan: solo dejan de decir de quién fueron.
/// </summary>
public sealed class CustomerCleanup(BusinessDatabase database, TimeProvider clock, ILogger<CustomerCleanup> logger) : BackgroundService
{
    /// <summary>Para no estorbar mientras el servidor arranca.</summary>
    private static readonly TimeSpan FirstWait = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan Interval = TimeSpan.FromDays(1);

    public async Task CleanAsync(CancellationToken cancellationToken)
    {
        await using var db = database.Open(null);
        await db.InTransactionAsync(token => db.Database.ExecuteSqlAsync($"SELECT forget_customers()", token), cancellationToken);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(FirstWait, clock, stoppingToken);
        while (true)
        {
            try
            {
                await CleanAsync(stoppingToken);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                logger.LogError(exception, "No se pudieron borrar los datos viejos de clientes");
            }

            await Task.Delay(Interval, clock, stoppingToken);
        }
    }
}
