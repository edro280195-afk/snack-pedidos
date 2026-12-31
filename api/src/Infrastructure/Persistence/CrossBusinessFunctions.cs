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

    /// <summary>Lo que necesita la página del cliente, que no tiene sesión, y las tareas que trabajan solas.</summary>
    public static void CreateForCustomers(MigrationBuilder migration)
    {
        // El QR trae el enlace corto de la tienda. Solo regresa a quién pertenece: el pedido se busca después, ya aislado.
        migration.Sql(
            """
            CREATE FUNCTION find_business(p_slug text)
            RETURNS uuid
            LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
            AS $$
                SELECT id FROM public.business WHERE slug = p_slug
            $$;
            """);
        AllowOnlyRuntime(migration, "find_business(text)");

        // Al arrancar, para retomar los avisos que quedaron a medias. Dice en qué negocio y a qué hora, no de quién son.
        migration.Sql(
            """
            CREATE FUNCTION queued_notices()
            RETURNS TABLE (business_id uuid, send_after timestamptz)
            LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
            AS $$
                SELECT DISTINCT n.business_id, n.send_after FROM public.notice n WHERE n.status = 'queued'
            $$;
            """);
        AllowOnlyRuntime(migration, "queued_notices()");

        // Los 90 días van fijos adentro: ni un error de la app podría borrar algo reciente.
        migration.Sql(ForgetCustomers(string.Empty));
        AllowOnlyRuntime(migration, "forget_customers()");
    }

    /// <summary>
    /// La lista de negocios del panel de plataforma. Exige la sesión vigente de quien administra, revisada aquí mismo: ni
    /// un error de la app podría enseñársela a una tienda. No dice nada de pedidos, clientes ni dinero.
    /// </summary>
    public static void CreateForPlatform(MigrationBuilder migration)
    {
        migration.Sql(
            """
            CREATE FUNCTION platform_businesses(p_session_hash text, p_now timestamptz)
            RETURNS TABLE (
                id uuid, name text, slug text, timezone text, plan_status text, trial_ends_at timestamptz,
                paid_until timestamptz, created_at timestamptz, last_seen_at timestamptz)
            LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
            AS $$
                SELECT b.id, b.name, b.slug, b.timezone, b.plan_status, b.trial_ends_at, b.paid_until, b.created_at,
                       greatest(
                           (SELECT max(d.last_seen_at) FROM public.device d WHERE d.business_id = b.id),
                           (SELECT max(u.created_at) FROM public.user_session u WHERE u.business_id = b.id))
                FROM public.business b
                WHERE EXISTS (
                    SELECT 1 FROM public.platform_session s
                    JOIN public.app_user a ON a.id = s.user_id
                    WHERE s.token_hash = p_session_hash AND s.revoked_at IS NULL AND s.expires_at > p_now
                      AND a.is_platform_admin AND NOT a.must_change_password AND s.created_at >= a.password_changed_at)
                ORDER BY b.name, b.id
            $$;
            """);
        AllowOnlyRuntime(migration, "platform_businesses(text, timestamptz)");
    }

    /// <summary>
    /// Las tiendas que su dueño encendió para que cualquiera las encuentre. Dice cuáles son y dónde quedan, nada más: su
    /// menú y su horario se leen después, una por una y ya aisladas. En práctica o en pausa no salen.
    /// </summary>
    public static void CreateForDirectory(MigrationBuilder migration)
    {
        migration.Sql(
            """
            CREATE FUNCTION listed_stores()
            RETURNS TABLE (
                business_id uuid, slug text, name text, state text, city text, latitude numeric, longitude numeric,
                attending boolean, categories text[], products text[])
            LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
            AS $$
                SELECT f.business_id, b.slug, b.name, f.state, f.city, f.latitude, f.longitude,
                    EXISTS (SELECT FROM public.sales_day d WHERE d.business_id = f.business_id AND d.closed_at IS NULL),
                    ARRAY(
                        SELECT c.name FROM public.category c
                        WHERE c.business_id = f.business_id AND c.active
                        ORDER BY c.sort_order, c.name),
                    ARRAY(
                        SELECT p.name FROM public.product p
                        JOIN public.category c ON c.business_id = p.business_id AND c.id = p.category_id AND c.active
                        WHERE p.business_id = f.business_id AND p.active AND p.available
                        ORDER BY p.sort_order, p.name)
                FROM public.storefront f
                JOIN public.business b ON b.id = f.business_id
                WHERE f.listed AND b.plan_status NOT IN ('practice', 'suspended')
                ORDER BY f.business_id
            $$;
            """);
        AllowOnlyRuntime(migration, "listed_stores()");
    }

    /// <summary>Lo que mandan desde la app: qué falta por contestar al arrancar, y borrar lo viejo.</summary>
    public static void CreateForPickups(MigrationBuilder migration)
    {
        // Dice en qué negocio y a qué hora se vence, no de quién es ni qué pidió.
        migration.Sql(
            """
            CREATE FUNCTION waiting_pickups()
            RETURNS TABLE (business_id uuid, expires_at timestamptz)
            LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
            AS $$
                SELECT p.business_id, max(p.expires_at) FROM public.pickup_request p
                WHERE p.status = 'pending' GROUP BY p.business_id
            $$;
            """);
        AllowOnlyRuntime(migration, "waiting_pickups()");

        // Lo pedido desde la app se borra a los 90 días, con el nombre de quien lo pidió. La venta se queda. A quien la
        // tienda ya no le recibe pedidos se le recuerda mientras siga regresando.
        migration.Sql(ForgetCustomers(
            """
            DELETE FROM public.pickup_request WHERE created_at < now() - interval '90 days';

            UPDATE public.pickup_request SET phone = NULL
            WHERE phone IS NOT NULL AND created_at < now() - interval '2 days';

            UPDATE public.pickup_request p SET visitor_id = NULL
            FROM public.visitor v
            WHERE v.id = p.visitor_id AND v.last_seen_at < now() - interval '90 days';

            DELETE FROM public.customer_block WHERE created_at < now() - interval '1 year';

            UPDATE public.customer_block b SET visitor_id = NULL
            FROM public.visitor v
            WHERE v.id = b.visitor_id AND v.last_seen_at < now() - interval '90 days';
            """));
        AllowOnlyRuntime(migration, "forget_customers()");
    }

    public static void DropForPickups(MigrationBuilder migration)
    {
        migration.Sql(ForgetCustomers(string.Empty));
        migration.Sql("DROP FUNCTION waiting_pickups();");
    }

    public static void DropForDirectory(MigrationBuilder migration) =>
        migration.Sql("DROP FUNCTION listed_stores();");

    public static void DropForPlatform(MigrationBuilder migration) =>
        migration.Sql("DROP FUNCTION platform_businesses(text, timestamptz);");

    public static void DropForCustomers(MigrationBuilder migration)
    {
        migration.Sql("DROP FUNCTION forget_customers();");
        migration.Sql("DROP FUNCTION queued_notices();");
        migration.Sql("DROP FUNCTION find_business(text);");
    }

    public static void Drop(MigrationBuilder migration)
    {
        migration.Sql("DROP FUNCTION claim_pairing(uuid, text, text, timestamptz);");
        migration.Sql("DROP FUNCTION user_memberships(uuid);");
    }

    /// <param name="extra">Lo que se agregó después, antes de borrar a los visitantes.</param>
    private static string ForgetCustomers(string extra) =>
        $"""
        CREATE OR REPLACE FUNCTION forget_customers()
        RETURNS void
        LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
        AS $$
            {extra}
            UPDATE public.customer_order SET customer_name = NULL
            WHERE customer_name IS NOT NULL AND created_at < now() - interval '90 days';

            DELETE FROM public.notice n
            WHERE n.send_after < now() - interval '90 days'
               OR EXISTS (
                   SELECT 1 FROM public.push_subscription s
                   JOIN public.visitor v ON v.id = s.visitor_id
                   WHERE s.id = n.push_subscription_id
                     AND (v.last_seen_at < now() - interval '90 days' OR s.disabled_at < now() - interval '90 days'));

            DELETE FROM public.push_subscription s
            USING public.visitor v
            WHERE v.id = s.visitor_id
              AND (v.last_seen_at < now() - interval '90 days' OR s.disabled_at < now() - interval '90 days');

            DELETE FROM public.visitor_link l
            USING public.visitor v
            WHERE v.id = l.visitor_id
              AND (v.last_seen_at < now() - interval '90 days' OR l.expires_at < now() - interval '1 day');

            DELETE FROM public.order_follower f
            USING public.visitor v
            WHERE v.id = f.visitor_id AND v.last_seen_at < now() - interval '90 days';

            DELETE FROM public.visitor WHERE last_seen_at < now() - interval '90 days';
        $$;
        """;

    private static void AllowOnlyRuntime(MigrationBuilder migration, string function)
    {
        migration.Sql($"REVOKE ALL ON FUNCTION {function} FROM PUBLIC;");
        migration.Sql($"GRANT EXECUTE ON FUNCTION {function} TO {RowSecurity.RuntimeRole};");
    }
}
