using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace SnackPedidos.Infrastructure.Persistence;

/// <summary>Deja la base lista: aplica migraciones y le da entrada al rol sin privilegios.</summary>
public static class DatabaseSetup
{
    public static async Task PrepareAsync(string migrationsConnection, string appConnection, CancellationToken cancellationToken)
    {
        var app = new NpgsqlConnectionStringBuilder(appConnection);
        if (app.Username != RowSecurity.RuntimeRole || string.IsNullOrEmpty(app.Password))
        {
            throw new InvalidOperationException(
                $"ConnectionStrings:App debe usar el rol {RowSecurity.RuntimeRole} y llevar contraseña.");
        }

        await using (var context = PersistenceSetup.CreateContext(migrationsConnection))
        {
            await context.Database.MigrateAsync(cancellationToken);
        }

        await using var connection = new NpgsqlConnection(migrationsConnection);
        await connection.OpenAsync(cancellationToken);

        // ALTER ROLE no acepta parámetros: PostgreSQL arma la instrucción y escapa la contraseña.
        await using var format = new NpgsqlCommand("SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', @role, @password)", connection);
        format.Parameters.AddWithValue("role", RowSecurity.RuntimeRole);
        format.Parameters.AddWithValue("password", app.Password);
        var statement = (string)(await format.ExecuteScalarAsync(cancellationToken))!;

        await using var alter = new NpgsqlCommand(statement, connection);
        await alter.ExecuteNonQueryAsync(cancellationToken);
    }
}
