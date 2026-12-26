using Microsoft.EntityFrameworkCore.Migrations;

namespace SnackPedidos.Infrastructure.Persistence;

/// <summary>
/// Las únicas operaciones que cruzan negocios. Corren con los permisos de quien migra, por eso cada una recibe
/// datos exactos, regresa lo mínimo y solo la puede ejecutar la app. Una prueba falla si aparece otra.
/// </summary>
public static class CrossBusinessFunctions
{
    public static void Create(MigrationBuilder migration)
    {
        // Al entrar todavía no se sabe el negocio: se pregunta en cuáles trabaja este usuario.
        migration.Sql(
            """
            CREATE FUNCTION user_memberships(p_user_id uuid)
            RETURNS TABLE (business_id uuid, business_name text, staff_member_id uuid)
            LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
            AS $$
                SELECT b.id, b.name, s.id
                FROM public.staff_member s
                JOIN public.business b ON b.id = s.business_id
                WHERE s.user_id = p_user_id AND s.active
                ORDER BY b.name, b.id
            $$;
            """);
        AllowOnlyRuntime(migration, "user_memberships(uuid)");

        // La tele recoge su credencial una sola vez, con el secreto que recibió al pedir el código.
        migration.Sql(
            """
            CREATE FUNCTION claim_pairing(p_id uuid, p_secret_hash text, p_device_token_hash text, p_now timestamptz)
            RETURNS uuid
            LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
            AS $$
                WITH claimed AS (
                    UPDATE public.pairing_request
                    SET claimed_at = p_now
                    WHERE id = p_id AND secret_hash = p_secret_hash AND approved_at IS NOT NULL
                      AND claimed_at IS NULL AND approved_at > p_now - interval '10 minutes'
                    RETURNING business_id, device_id
                )
                UPDATE public.device d
                SET token_hash = p_device_token_hash
                FROM claimed c
                WHERE d.id = c.device_id AND d.business_id = c.business_id AND d.revoked_at IS NULL
                RETURNING d.business_id
            $$;
            """);
        AllowOnlyRuntime(migration, "claim_pairing(uuid, text, text, timestamptz)");
    }

    public static void Drop(MigrationBuilder migration)
    {
        migration.Sql("DROP FUNCTION claim_pairing(uuid, text, text, timestamptz);");
        migration.Sql("DROP FUNCTION user_memberships(uuid);");
    }

    private static void AllowOnlyRuntime(MigrationBuilder migration, string function)
    {
        migration.Sql($"REVOKE ALL ON FUNCTION {function} FROM PUBLIC;");
        migration.Sql($"GRANT EXECUTE ON FUNCTION {function} TO {RowSecurity.RuntimeRole};");
    }
}
