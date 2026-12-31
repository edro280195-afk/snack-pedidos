using Npgsql;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Tests.Isolation;

/// <summary>Las funciones que se saltan el aislamiento son pocas, conocidas y solo las usa la app.</summary>
public sealed class CrossBusinessFunctionTests(DatabaseFixture database)
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Solo_existen_las_revisadas_y_con_ruta_de_busqueda_fija()
    {
        await using var connection = await database.OpenConnectionAsync(database.AdminConnection);
        await using var command = new NpgsqlCommand(
            """
            SELECT p.proname,
                   coalesce('search_path=pg_catalog, pg_temp' = ANY(p.proconfig), false),
                   EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0),
                   has_function_privilege(@role, p.oid, 'EXECUTE')
            FROM pg_proc p
            WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
            ORDER BY p.proname
            """,
            connection);
        command.Parameters.AddWithValue("role", RowSecurity.RuntimeRole);

        var found = new List<(string Name, bool FixedPath, bool OpenToAll, bool ForApp)>();
        await using var reader = await command.ExecuteReaderAsync(Token);
        while (await reader.ReadAsync(Token))
        {
            found.Add((reader.GetString(0), reader.GetBoolean(1), reader.GetBoolean(2), reader.GetBoolean(3)));
        }

        string[] reviewed = [
            "claim_pairing", "find_business", "forget_customers", "listed_stores", "platform_businesses", "queued_notices", "user_memberships",
            "waiting_pickups"];
        Assert.Equal(reviewed.Select(name => (name, true, false, true)), found);
    }
}
