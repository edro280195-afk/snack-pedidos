using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261227051158_OfflineCounters : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "ix_customer_order_business_id_sales_day_id_folio",
            table: "customer_order");

        migrationBuilder.AddColumn<string>(
            name: "letter",
            table: "device",
            type: "text",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "folio_letter",
            table: "customer_order",
            type: "text",
            nullable: true);

        // Los mostradores que ya existen reciben su letra en el orden en que se vincularon.
        migrationBuilder.Sql(
            """
            UPDATE device
            SET letter = numbered.letter
            FROM (
                SELECT id, (string_to_array('A,B,C,D,E,F,G,H,J,K,L,M,N,P,Q,R,S,T,U,V,W,X,Y,Z', ','))[
                    row_number() OVER (PARTITION BY business_id ORDER BY created_at, id)] AS letter
                FROM device
                WHERE role = 'counter' AND revoked_at IS NULL
                UNION ALL
                SELECT id, 'A' FROM device WHERE role = 'counter' AND revoked_at IS NOT NULL
            ) AS numbered
            WHERE device.id = numbered.id;
            """);

        migrationBuilder.CreateIndex(
            name: "ix_device_business_id_letter",
            table: "device",
            columns: new[] { "business_id", "letter" },
            unique: true,
            filter: "revoked_at IS NULL");

        migrationBuilder.AddCheckConstraint(
            name: "ck_device_letter_counter",
            table: "device",
            sql: "(role = 'counter') = (letter IS NOT NULL)");

        migrationBuilder.CreateIndex(
            name: "ix_customer_order_business_id_sales_day_id_folio_folio_letter",
            table: "customer_order",
            columns: new[] { "business_id", "sales_day_id", "folio", "folio_letter" },
            unique: true)
            .Annotation("Npgsql:NullsDistinct", false);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "ix_device_business_id_letter",
            table: "device");

        migrationBuilder.DropCheckConstraint(
            name: "ck_device_letter_counter",
            table: "device");

        migrationBuilder.DropIndex(
            name: "ix_customer_order_business_id_sales_day_id_folio_folio_letter",
            table: "customer_order");

        migrationBuilder.DropColumn(
            name: "letter",
            table: "device");

        migrationBuilder.DropColumn(
            name: "folio_letter",
            table: "customer_order");

        migrationBuilder.CreateIndex(
            name: "ix_customer_order_business_id_sales_day_id_folio",
            table: "customer_order",
            columns: new[] { "business_id", "sales_day_id", "folio" },
            unique: true);
    }
}
