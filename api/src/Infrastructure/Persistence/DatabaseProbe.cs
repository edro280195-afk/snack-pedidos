using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace SnackPedidos.Infrastructure.Persistence;

public enum DatabaseState
{
    Ready,
    Unreachable,
    NotPrepared,
    UnsafeRole,
}

/// <summary>Revisa que la base responda, esté al día y que la app no use un rol que se salte el aislamiento.</summary>
public sealed class DatabaseProbe
{
    private readonly string _connectionString;
    private readonly HashSet<string> _expectedMigrations;

    public DatabaseProbe(string connectionString)
    {
        _connectionString = new NpgsqlConnectionStringBuilder(connectionString) { Timeout = 5, CommandTimeout = 5 }.ConnectionString;
        using var context = PersistenceSetup.CreateContext(connectionString);
        _expectedMigrations = [.. context.Database.GetMigrations()];
    }

    public async Task<DatabaseState> CheckAsync(CancellationToken cancellationToken)
    {
        try
        {
            await using var connection = new NpgsqlConnection(_connectionString);
            await connection.OpenAsync(cancellationToken);

            if (await CanBypassIsolationAsync(connection, cancellationToken))
            {
                return DatabaseState.UnsafeRole;
            }

            var applied = await ReadMigrationsAsync(connection, cancellationToken);
            return _expectedMigrations.IsSubsetOf(applied) ? DatabaseState.Ready : DatabaseState.NotPrepared;
        }
        catch (PostgresException exception) when (exception.SqlState == PostgresErrorCodes.UndefinedTable)
        {
            return DatabaseState.NotPrepared;
        }
        catch (Exception exception) when (exception is NpgsqlException or TimeoutException)
        {
            return DatabaseState.Unreachable;
        }
    }

    private static async Task<bool> CanBypassIsolationAsync(NpgsqlConnection connection, CancellationToken cancellationToken)
    {
        await using var command = new NpgsqlCommand(
            """
            SELECT EXISTS (
                SELECT 1 FROM pg_roles
                WHERE (rolsuper OR rolbypassrls) AND pg_has_role(current_user, oid, 'MEMBER')
            ) OR EXISTS (
                SELECT 1 FROM pg_class
                WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND pg_has_role(current_user, relowner, 'MEMBER')
            )
            """,
            connection);
        return (bool)(await command.ExecuteScalarAsync(cancellationToken))!;
    }

    private static async Task<HashSet<string>> ReadMigrationsAsync(NpgsqlConnection connection, CancellationToken cancellationToken)
    {
        await using var command = new NpgsqlCommand($"SELECT migration_id FROM {PersistenceSetup.HistoryTable}", connection);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var applied = new HashSet<string>();
        while (await reader.ReadAsync(cancellationToken))
        {
            applied.Add(reader.GetString(0));
        }

        return applied;
    }
}
