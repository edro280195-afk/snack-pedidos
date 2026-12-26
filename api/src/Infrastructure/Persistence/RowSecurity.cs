using Microsoft.EntityFrameworkCore.Migrations;

namespace SnackPedidos.Infrastructure.Persistence;

/// <summary>
/// Aislamiento por fila. Toda migración que cree una tabla debe llamar a uno de estos métodos;
/// una prueba falla si alguna queda sin protección.
/// </summary>
public static class RowSecurity
{
    public const string RuntimeRole = "app_runtime";

    /// <summary>Crea la función que lee el negocio de la transacción y el rol sin privilegios de la app.</summary>
    public static void Prepare(MigrationBuilder migration)
    {
        migration.Sql(
            """
            CREATE FUNCTION current_business_id() RETURNS uuid
            LANGUAGE sql STABLE PARALLEL SAFE
            AS $$ SELECT nullif(current_setting('app.business_id', true), '')::uuid $$;
            """);

        // Sin contraseña ni permiso de entrada: eso lo agrega "database prepare" con un secreto que no vive aquí.
        migration.Sql(
            $"""
            DO $$
            BEGIN
                IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{RuntimeRole}') THEN
                    CREATE ROLE {RuntimeRole} NOLOGIN;
                END IF;
            END $$;
            """);

        migration.Sql($"GRANT USAGE ON SCHEMA public TO {RuntimeRole};");
        migration.Sql($"GRANT SELECT ON {PersistenceSetup.HistoryTable} TO {RuntimeRole};");
    }

    /// <summary>Tablas con business_id: solo se ven y se tocan las filas del negocio activo.</summary>
    public static void ProtectBusinessTables(MigrationBuilder migration, params string[] tables)
    {
        foreach (var table in tables)
        {
            Protect(migration, table, "business_id = (SELECT current_business_id())");
        }
    }

    /// <summary>Tablas con una regla distinta, por ejemplo la del propio negocio.</summary>
    public static void Protect(MigrationBuilder migration, string table, string condition)
    {
        migration.Sql($"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;");
        migration.Sql($"ALTER TABLE {table} FORCE ROW LEVEL SECURITY;");
        migration.Sql($"CREATE POLICY business_isolation ON {table} USING ({condition}) WITH CHECK ({condition});");
        AllowRuntime(migration, table);
    }

    /// <summary>Tablas de la plataforma, sin negocio.</summary>
    public static void AllowRuntime(MigrationBuilder migration, string table) =>
        migration.Sql($"GRANT SELECT, INSERT, UPDATE, DELETE ON {table} TO {RuntimeRole};");
}
