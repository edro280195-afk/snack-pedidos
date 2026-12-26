using Microsoft.EntityFrameworkCore.Migrations;

namespace SnackPedidos.Infrastructure.Persistence;

/// <summary>
/// Un corte guardado se queda para siempre tal como se cerró. Lo cuida la base, así que ni un error de la app puede
/// borrarlo, cambiarlo o meterle dinero después.
/// </summary>
public static class ClosedDayProtection
{
    private const string Money = "sales_day, cash_count, cash_movement, payment, order_event";
    private const string WrittenOnce = "cash_count, cash_movement, order_event";

    public static void Add(MigrationBuilder migration)
    {
        migration.Sql($"REVOKE DELETE ON {Money} FROM {RowSecurity.RuntimeRole};");
        migration.Sql($"REVOKE UPDATE ON {WrittenOnce} FROM {RowSecurity.RuntimeRole};");

        migration.Sql(
            """
            CREATE FUNCTION keep_closed_day() RETURNS trigger
            LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
            AS $$
            BEGIN
                RAISE EXCEPTION 'Un corte guardado no se cambia.' USING ERRCODE = 'integrity_constraint_violation';
            END $$;
            """);
        migration.Sql(
            """
            CREATE TRIGGER keep_closed_day BEFORE UPDATE OR DELETE ON sales_day
            FOR EACH ROW WHEN (OLD.closed_at IS NOT NULL) EXECUTE FUNCTION keep_closed_day();
            """);

        migration.Sql(
            """
            CREATE FUNCTION keep_closed_money() RETURNS trigger
            LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
            AS $$
            BEGIN
                IF EXISTS (
                    SELECT 1 FROM public.sales_day day
                    WHERE day.closed_at IS NOT NULL
                      AND (day.id = NEW.sales_day_id OR (TG_OP = 'UPDATE' AND day.id = OLD.sales_day_id)))
                THEN
                    RAISE EXCEPTION 'Ese día ya tiene su corte.' USING ERRCODE = 'integrity_constraint_violation';
                END IF;
                RETURN NEW;
            END $$;
            """);
        foreach (var table in new[] { "payment", "cash_movement" })
        {
            migration.Sql(
                $"""
                CREATE TRIGGER keep_closed_money BEFORE INSERT OR UPDATE ON {table}
                FOR EACH ROW EXECUTE FUNCTION keep_closed_money();
                """);
        }
    }

    public static void Remove(MigrationBuilder migration)
    {
        migration.Sql("DROP TRIGGER keep_closed_money ON payment;");
        migration.Sql("DROP TRIGGER keep_closed_money ON cash_movement;");
        migration.Sql("DROP TRIGGER keep_closed_day ON sales_day;");
        migration.Sql("DROP FUNCTION keep_closed_money();");
        migration.Sql("DROP FUNCTION keep_closed_day();");
        migration.Sql($"GRANT UPDATE, DELETE ON {Money} TO {RowSecurity.RuntimeRole};");
    }
}
