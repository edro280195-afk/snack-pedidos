using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261230000227_StaffChanges : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "staff_change",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                staff_member_id = table.Column<Guid>(type: "uuid", nullable: false),
                changed_by_id = table.Column<Guid>(type: "uuid", nullable: false),
                kind = table.Column<string>(type: "text", nullable: false),
                old_role = table.Column<string>(type: "text", nullable: true),
                new_role = table.Column<string>(type: "text", nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_staff_change", x => x.id);
                table.CheckConstraint("ck_staff_change_kind", "kind IN ('added', 'role', 'sales_day_on', 'sales_day_off', 'access_on', 'access_off')");
                table.CheckConstraint("ck_staff_change_new_role", "new_role IN ('owner', 'manager', 'cashier', 'kitchen')");
                table.CheckConstraint("ck_staff_change_old_role", "old_role IN ('owner', 'manager', 'cashier', 'kitchen')");
                table.ForeignKey(
                    name: "fk_staff_change_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_staff_change_staff_member_business_id_changed_by_id",
                    columns: x => new { x.business_id, x.changed_by_id },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_staff_change_staff_member_business_id_staff_member_id",
                    columns: x => new { x.business_id, x.staff_member_id },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name: "ix_staff_change_business_id_changed_by_id",
            table: "staff_change",
            columns: new[] { "business_id", "changed_by_id" });

        migrationBuilder.CreateIndex(
            name: "ix_staff_change_business_id_staff_member_id_created_at",
            table: "staff_change",
            columns: new[] { "business_id", "staff_member_id", "created_at" });

        // Quién dio o quitó un permiso se queda escrito: ni la API puede cambiarlo.
        RowSecurity.ProtectBusinessTables(migrationBuilder, "staff_change");
        migrationBuilder.Sql($"REVOKE UPDATE, DELETE ON staff_change FROM {RowSecurity.RuntimeRole};");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "staff_change");
    }
}
