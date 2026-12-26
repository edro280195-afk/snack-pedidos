using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SnackPedidos.Infrastructure.Persistence;

/// <summary>
/// Le dice a PostgreSQL a qué negocio pertenece cada transacción. El valor muere con ella, así que una
/// conexión reutilizada nunca conserva el negocio anterior.
/// </summary>
public sealed class BusinessTransactionInterceptor : DbTransactionInterceptor
{
    public override DbTransaction TransactionStarted(DbConnection connection, TransactionEndEventData eventData, DbTransaction result)
    {
        using var command = CreateCommand(connection, eventData, result);
        command.ExecuteNonQuery();
        return result;
    }

    public override async ValueTask<DbTransaction> TransactionStartedAsync(
        DbConnection connection,
        TransactionEndEventData eventData,
        DbTransaction result,
        CancellationToken cancellationToken = default)
    {
        await using var command = CreateCommand(connection, eventData, result);
        await command.ExecuteNonQueryAsync(cancellationToken);
        return result;
    }

    private static DbCommand CreateCommand(DbConnection connection, TransactionEndEventData eventData, DbTransaction transaction)
    {
        var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "SELECT set_config('app.business_id', @business_id, true)";

        var parameter = command.CreateParameter();
        parameter.ParameterName = "business_id";
        parameter.Value = (eventData.Context as AppDbContext)?.CurrentBusinessId?.ToString() ?? string.Empty;
        command.Parameters.Add(parameter);
        return command;
    }
}
