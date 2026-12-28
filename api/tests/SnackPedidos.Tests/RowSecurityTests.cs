using Npgsql;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Tests;

/// <summary>La base protege a cada negocio aunque el código de la app se equivoque.</summary>
public sealed class RowSecurityTests(DatabaseFixture database)
{
    private static readonly string[] TablesWithoutBusiness = ["app_user", "password_reset", "platform_session", PersistenceSetup.HistoryTable];

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Toda_tabla_de_negocio_tiene_aislamiento_forzado_en_lectura_y_escritura()
    {
        await using var connection = await database.OpenConnectionAsync(database.AdminConnection);
        await using var command = new NpgsqlCommand(
            """
            SELECT c.relname
            FROM pg_class c
            WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
              AND NOT (c.relname = ANY(@exempt))
              AND NOT (c.relrowsecurity AND c.relforcerowsecurity AND EXISTS (
                  SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = c.oid AND p.polcmd = '*'
                    AND pg_get_expr(p.polqual, p.polrelid) LIKE '%current_business_id()%'
                    AND pg_get_expr(p.polwithcheck, p.polrelid) LIKE '%current_business_id()%'))
            """,
            connection);
        command.Parameters.AddWithValue("exempt", TablesWithoutBusiness);

        Assert.Empty(await ReadNamesAsync(command));
    }

    [Fact]
    public async Task Las_tablas_exentas_no_guardan_datos_de_un_negocio()
    {
        await using var connection = await database.OpenConnectionAsync(database.AdminConnection);
        await using var command = new NpgsqlCommand(
            "SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'business_id' AND table_name = ANY(@exempt)",
            connection);
        command.Parameters.AddWithValue("exempt", TablesWithoutBusiness);

        Assert.Empty(await ReadNamesAsync(command));
    }

    [Fact]
    public async Task Toda_relacion_entre_tablas_de_negocio_incluye_el_negocio()
    {
        await using var connection = await database.OpenConnectionAsync(database.AdminConnection);
        await using var command = new NpgsqlCommand(
            """
            SELECT k.conname
            FROM pg_constraint k
            WHERE k.contype = 'f' AND k.connamespace = 'public'::regnamespace
              AND k.confrelid NOT IN ('business'::regclass, 'app_user'::regclass)
              AND NOT EXISTS (
                  SELECT 1 FROM pg_attribute a
                  WHERE a.attrelid = k.conrelid AND a.attnum = ANY(k.conkey)
                    AND a.attname = CASE k.conrelid WHEN 'business'::regclass THEN 'id' ELSE 'business_id' END)
            """,
            connection);

        Assert.Empty(await ReadNamesAsync(command));
    }

    [Fact]
    public async Task El_rol_de_la_app_no_tiene_privilegios_ni_es_dueno_de_tablas()
    {
        await using var connection = await database.OpenConnectionAsync(database.AppConnection);
        await using var command = new NpgsqlCommand(
            """
            SELECT r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb
                OR EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = r.oid)
                OR EXISTS (SELECT 1 FROM pg_class c WHERE c.relowner = r.oid)
                OR has_schema_privilege(r.oid, 'public', 'CREATE')
            FROM pg_roles r WHERE r.rolname = current_user
            """,
            connection);

        Assert.False((bool)(await command.ExecuteScalarAsync(Token))!);
        Assert.Equal(DatabaseState.Ready, await new DatabaseProbe(database.AppConnection).CheckAsync(Token));
    }

    [Theory]
    [InlineData("ALTER TABLE product DISABLE ROW LEVEL SECURITY")]
    [InlineData("ALTER TABLE product NO FORCE ROW LEVEL SECURITY")]
    [InlineData("DROP POLICY business_isolation ON product")]
    [InlineData("CREATE POLICY todo ON product USING (true)")]
    [InlineData("ALTER ROLE app_runtime BYPASSRLS")]
    [InlineData("SET ROLE postgres")]
    [InlineData("SET SESSION AUTHORIZATION postgres")]
    [InlineData("TRUNCATE product CASCADE")]
    [InlineData("SET row_security = off; SELECT * FROM product")]
    [InlineData("CREATE FUNCTION current_business_id(x int) RETURNS int LANGUAGE sql AS 'SELECT 1'")]
    public async Task El_rol_de_la_app_no_puede_quitar_el_aislamiento(string sql)
    {
        await using var connection = await database.OpenConnectionAsync(database.AppConnection);
        await using var command = new NpgsqlCommand(sql, connection);

        var error = await Assert.ThrowsAsync<PostgresException>(() => command.ExecuteNonQueryAsync(Token));

        Assert.Equal(PostgresErrorCodes.InsufficientPrivilege, error.SqlState);
    }

    [Fact]
    public async Task Sin_negocio_no_se_ve_nada()
    {
        await using var connection = await database.OpenConnectionAsync(database.AppConnection);

        Assert.Equal(0, await CountAsync(connection, "SELECT count(*) FROM product"));
        Assert.Equal(0, await CountAsync(connection, "SELECT count(*) FROM business"));
    }

    [Fact]
    public async Task Un_negocio_solo_ve_lo_suyo_aunque_la_consulta_no_filtre()
    {
        await using var connection = await database.OpenConnectionAsync(database.AppConnection);
        await using var transaction = await BeginAsync(connection, database.ShopA);

        await using var command = new NpgsqlCommand("SELECT DISTINCT business_id::text FROM product", connection);

        Assert.Equal([database.ShopA.BusinessId.ToString()], await ReadNamesAsync(command));
        Assert.Equal(1, await CountAsync(connection, "SELECT count(*) FROM business"));
    }

    [Fact]
    public async Task Un_negocio_no_puede_cambiar_ni_borrar_lo_de_otro()
    {
        await using var connection = await database.OpenConnectionAsync(database.AppConnection);
        await using var transaction = await BeginAsync(connection, database.ShopA);

        Assert.Equal(0, await ExecuteAsync(connection, "UPDATE product SET base_price = 1 WHERE id = @id", database.ShopB.ProductId));
        Assert.Equal(0, await ExecuteAsync(connection, "DELETE FROM product WHERE id = @id", database.ShopB.ProductId));
        Assert.Equal(1, await ExecuteAsync(connection, "UPDATE product SET base_price = 60 WHERE id = @id", database.ShopA.ProductId));
    }

    [Fact]
    public async Task Un_negocio_no_puede_escribir_a_nombre_de_otro()
    {
        await using var connection = await database.OpenConnectionAsync(database.AppConnection);

        await using (await BeginAsync(connection, database.ShopA))
        {
            var insert = await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(
                connection,
                "INSERT INTO category (id, business_id, name, art_key, sort_order, active) VALUES (gen_random_uuid(), @id, 'Ajena', 'x', 0, true)",
                database.ShopB.BusinessId));
            Assert.Equal(PostgresErrorCodes.InsufficientPrivilege, insert.SqlState);
        }

        await using (await BeginAsync(connection, database.ShopA))
        {
            var move = await Assert.ThrowsAsync<PostgresException>(() =>
                ExecuteAsync(connection, "UPDATE category SET business_id = @id", database.ShopB.BusinessId));
            Assert.Equal(PostgresErrorCodes.InsufficientPrivilege, move.SqlState);
        }
    }

    [Fact]
    public async Task La_base_rechaza_ligar_datos_de_dos_negocios_incluso_al_administrador()
    {
        await using var connection = await database.OpenConnectionAsync(database.AdminConnection);
        await using var command = new NpgsqlCommand("UPDATE product SET category_id = @category WHERE id = @product", connection);
        command.Parameters.AddWithValue("category", database.ShopB.CategoryId);
        command.Parameters.AddWithValue("product", database.ShopA.ProductId);

        var error = await Assert.ThrowsAsync<PostgresException>(() => command.ExecuteNonQueryAsync(Token));

        Assert.Equal(PostgresErrorCodes.ForeignKeyViolation, error.SqlState);
    }

    [Fact]
    public async Task El_negocio_se_olvida_al_terminar_la_transaccion()
    {
        await using var connection = await database.OpenConnectionAsync(database.AppConnection);
        await using (var transaction = await BeginAsync(connection, database.ShopA))
        {
            Assert.Equal(1, await CountAsync(connection, "SELECT count(*) FROM business"));
            await transaction.CommitAsync(Token);
        }

        Assert.Equal(0, await CountAsync(connection, "SELECT count(*) FROM business"));
    }

    [Fact]
    public async Task Solo_puede_haber_un_dia_de_venta_abierto_por_negocio()
    {
        await using var connection = await database.OpenConnectionAsync(database.AppConnection);
        await using var transaction = await BeginAsync(connection, database.ShopA);

        var error = await Assert.ThrowsAsync<PostgresException>(() => ExecuteAsync(
            connection,
            """
            INSERT INTO sales_day (id, business_id, label_date, sequence, opened_at, opened_by, opened_device_id, opening_cash, is_practice)
            SELECT gen_random_uuid(), business_id, label_date, sequence + 1, now(), opened_by, opened_device_id, 0, false FROM sales_day WHERE id = @id
            """,
            database.ShopA.SalesDayId));

        Assert.Equal("ix_sales_day_only_one_open", error.ConstraintName);
    }

    private static async Task<NpgsqlTransaction> BeginAsync(NpgsqlConnection connection, Shop shop)
    {
        var transaction = await connection.BeginTransactionAsync(Token);
        await using var command = new NpgsqlCommand("SELECT set_config('app.business_id', @id, true)", connection);
        command.Parameters.AddWithValue("id", shop.BusinessId.ToString());
        await command.ExecuteNonQueryAsync(Token);
        return transaction;
    }

    private static async Task<int> ExecuteAsync(NpgsqlConnection connection, string sql, Guid id)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        command.Parameters.AddWithValue("id", id);
        return await command.ExecuteNonQueryAsync(Token);
    }

    private static async Task<long> CountAsync(NpgsqlConnection connection, string sql)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        return (long)(await command.ExecuteScalarAsync(Token))!;
    }

    private static async Task<List<string>> ReadNamesAsync(NpgsqlCommand command)
    {
        var names = new List<string>();
        await using var reader = await command.ExecuteReaderAsync(Token);
        while (await reader.ReadAsync(Token))
        {
            names.Add(reader.GetString(0));
        }

        return names;
    }
}
