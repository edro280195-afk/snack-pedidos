using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261226185113_Access : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "ix_pairing_request_code_hash",
            table: "pairing_request");

        migrationBuilder.DropColumn(
            name: "attempts",
            table: "pairing_request");

        migrationBuilder.AddColumn<Guid>(
            name: "device_id",
            table: "user_session",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "method",
            table: "user_session",
            type: "text",
            nullable: false);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "claimed_at",
            table: "pairing_request",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "secret_hash",
            table: "pairing_request",
            type: "text",
            nullable: false);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "password_changed_at",
            table: "app_user",
            type: "timestamp with time zone",
            nullable: false);

        migrationBuilder.CreateTable(
            name: "pin_attempt",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                device_id = table.Column<Guid>(type: "uuid", nullable: false),
                staff_member_id = table.Column<Guid>(type: "uuid", nullable: false),
                failed_attempts = table.Column<int>(type: "integer", nullable: false),
                locked_until = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_pin_attempt", x => x.id);
                table.ForeignKey(
                    name: "fk_pin_attempt_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_pin_attempt_device_business_id_device_id",
                    columns: x => new { x.business_id, x.device_id },
                    principalTable: "device",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_pin_attempt_staff_member_business_id_staff_member_id",
                    columns: x => new { x.business_id, x.staff_member_id },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name: "ix_user_session_business_id_device_id",
            table: "user_session",
            columns: new[] { "business_id", "device_id" });

        migrationBuilder.AddCheckConstraint(
            name: "ck_user_session_method",
            table: "user_session",
            sql: "method IN ('password', 'pin')");

        migrationBuilder.CreateIndex(
            name: "ix_pairing_request_code_hash",
            table: "pairing_request",
            column: "code_hash",
            unique: true,
            filter: "approved_at IS NULL");

        migrationBuilder.CreateIndex(
            name: "ix_pin_attempt_business_id_device_id_staff_member_id",
            table: "pin_attempt",
            columns: new[] { "business_id", "device_id", "staff_member_id" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_pin_attempt_business_id_staff_member_id",
            table: "pin_attempt",
            columns: new[] { "business_id", "staff_member_id" });

        migrationBuilder.AddForeignKey(
            name: "fk_user_session_device_business_id_device_id",
            table: "user_session",
            columns: new[] { "business_id", "device_id" },
            principalTable: "device",
            principalColumns: new[] { "business_id", "id" },
            onDelete: ReferentialAction.Restrict);

        RowSecurity.ProtectBusinessTables(migrationBuilder, "pin_attempt");
        CrossBusinessFunctions.Create(migrationBuilder);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        CrossBusinessFunctions.Drop(migrationBuilder);

        migrationBuilder.DropForeignKey(
            name: "fk_user_session_device_business_id_device_id",
            table: "user_session");

        migrationBuilder.DropTable(
            name: "pin_attempt");

        migrationBuilder.DropIndex(
            name: "ix_user_session_business_id_device_id",
            table: "user_session");

        migrationBuilder.DropCheckConstraint(
            name: "ck_user_session_method",
            table: "user_session");

        migrationBuilder.DropIndex(
            name: "ix_pairing_request_code_hash",
            table: "pairing_request");

        migrationBuilder.DropColumn(
            name: "device_id",
            table: "user_session");

        migrationBuilder.DropColumn(
            name: "method",
            table: "user_session");

        migrationBuilder.DropColumn(
            name: "claimed_at",
            table: "pairing_request");

        migrationBuilder.DropColumn(
            name: "secret_hash",
            table: "pairing_request");

        migrationBuilder.DropColumn(
            name: "password_changed_at",
            table: "app_user");

        migrationBuilder.AddColumn<int>(
            name: "attempts",
            table: "pairing_request",
            type: "integer",
            nullable: false,
            defaultValue: 0);

        migrationBuilder.CreateIndex(
            name: "ix_pairing_request_code_hash",
            table: "pairing_request",
            column: "code_hash");
    }
}
