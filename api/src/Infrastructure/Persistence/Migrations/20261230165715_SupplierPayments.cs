using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261230165715_SupplierPayments : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "needs_purchase",
            table: "cash_movement",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<Guid>(
            name: "supplier_id",
            table: "cash_movement",
            type: "uuid",
            nullable: true);

        migrationBuilder.CreateTable(
            name: "cash_settlement",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                cash_movement_id = table.Column<Guid>(type: "uuid", nullable: false),
                purchase_id = table.Column<Guid>(type: "uuid", nullable: true),
                adjustment_id = table.Column<Guid>(type: "uuid", nullable: true),
                awaits_return = table.Column<bool>(type: "boolean", nullable: false),
                staff_member_id = table.Column<Guid>(type: "uuid", nullable: false),
                device_id = table.Column<Guid>(type: "uuid", nullable: true),
                signed_in = table.Column<bool>(type: "boolean", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_cash_settlement", x => x.id);
                table.CheckConstraint("ck_cash_settlement_only_purchases_wait", "NOT awaits_return OR (purchase_id IS NOT NULL AND adjustment_id IS NULL)");
                table.ForeignKey(
                    name: "fk_cash_settlement_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_cash_settlement_cash_movement_business_id_adjustment_id",
                    columns: x => new { x.business_id, x.adjustment_id },
                    principalTable: "cash_movement",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_cash_settlement_cash_movement_business_id_cash_movement_id",
                    columns: x => new { x.business_id, x.cash_movement_id },
                    principalTable: "cash_movement",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_cash_settlement_device_business_id_device_id",
                    columns: x => new { x.business_id, x.device_id },
                    principalTable: "device",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_cash_settlement_purchase_business_id_purchase_id",
                    columns: x => new { x.business_id, x.purchase_id },
                    principalTable: "purchase",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_cash_settlement_staff_member_business_id_staff_member_id",
                    columns: x => new { x.business_id, x.staff_member_id },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name: "ix_cash_movement_business_id_supplier_id",
            table: "cash_movement",
            columns: new[] { "business_id", "supplier_id" });

        migrationBuilder.CreateIndex(
            name: "ix_cash_movement_needs_purchase",
            table: "cash_movement",
            column: "business_id",
            filter: "needs_purchase");

        migrationBuilder.AddCheckConstraint(
            name: "ck_cash_movement_only_out_buys",
            table: "cash_movement",
            sql: "kind = 'out' OR (supplier_id IS NULL AND NOT needs_purchase)");

        migrationBuilder.CreateIndex(
            name: "ix_cash_settlement_business_id_adjustment_id",
            table: "cash_settlement",
            columns: new[] { "business_id", "adjustment_id" });

        migrationBuilder.CreateIndex(
            name: "ix_cash_settlement_business_id_cash_movement_id_awaits_return",
            table: "cash_settlement",
            columns: new[] { "business_id", "cash_movement_id", "awaits_return" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_cash_settlement_business_id_device_id",
            table: "cash_settlement",
            columns: new[] { "business_id", "device_id" });

        migrationBuilder.CreateIndex(
            name: "ix_cash_settlement_business_id_purchase_id",
            table: "cash_settlement",
            columns: new[] { "business_id", "purchase_id" });

        migrationBuilder.CreateIndex(
            name: "ix_cash_settlement_business_id_staff_member_id",
            table: "cash_settlement",
            columns: new[] { "business_id", "staff_member_id" });

        migrationBuilder.AddForeignKey(
            name: "fk_cash_movement_supplier_business_id_supplier_id",
            table: "cash_movement",
            columns: new[] { "business_id", "supplier_id" },
            principalTable: "supplier",
            principalColumns: new[] { "business_id", "id" },
            onDelete: ReferentialAction.Restrict);

        // En qué terminó el dinero que salió se escribe una vez, igual que la salida.
        RowSecurity.ProtectBusinessTables(migrationBuilder, "cash_settlement");
        migrationBuilder.Sql($"REVOKE UPDATE, DELETE ON cash_settlement FROM {RowSecurity.RuntimeRole};");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "fk_cash_movement_supplier_business_id_supplier_id",
            table: "cash_movement");

        migrationBuilder.DropTable(
            name: "cash_settlement");

        migrationBuilder.DropIndex(
            name: "ix_cash_movement_business_id_supplier_id",
            table: "cash_movement");

        migrationBuilder.DropIndex(
            name: "ix_cash_movement_needs_purchase",
            table: "cash_movement");

        migrationBuilder.DropCheckConstraint(
            name: "ck_cash_movement_only_out_buys",
            table: "cash_movement");

        migrationBuilder.DropColumn(
            name: "needs_purchase",
            table: "cash_movement");

        migrationBuilder.DropColumn(
            name: "supplier_id",
            table: "cash_movement");
    }
}
