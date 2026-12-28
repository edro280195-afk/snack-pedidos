using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261228051859_PlanAndPlatform : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "has_sample_prices",
            table: "business",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "practice_ended_at",
            table: "business",
            type: "timestamp with time zone",
            nullable: true);

        // Quien ya había empezado antes de esta versión no vuelve a practicar.
        migrationBuilder.Sql(
            "UPDATE business SET practice_ended_at = coalesce(trial_started_at, created_at) WHERE plan_status <> 'practice';");

        migrationBuilder.CreateTable(
            name: "platform_action",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                kind = table.Column<string>(type: "text", nullable: false),
                actor = table.Column<string>(type: "text", nullable: false),
                detail = table.Column<string>(type: "text", nullable: true),
                amount = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: true),
                covered_until = table.Column<DateOnly>(type: "date", nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_platform_action", x => x.id);
                table.CheckConstraint("ck_platform_action_kind", "kind IN ('created', 'paid', 'suspended', 'resumed', 'owner_reset')");
                table.ForeignKey(
                    name: "fk_platform_action_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "platform_session",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                user_id = table.Column<Guid>(type: "uuid", nullable: false),
                token_hash = table.Column<string>(type: "text", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                revoked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_platform_session", x => x.id);
                table.ForeignKey(
                    name: "fk_platform_session_app_user_user_id",
                    column: x => x.user_id,
                    principalTable: "app_user",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.AddCheckConstraint(
            name: "ck_business_practice",
            table: "business",
            sql: "plan_status <> 'practice' OR practice_ended_at IS NULL");

        migrationBuilder.CreateIndex(
            name: "ix_platform_action_business_id_created_at",
            table: "platform_action",
            columns: new[] { "business_id", "created_at" });

        migrationBuilder.CreateIndex(
            name: "ix_platform_session_token_hash",
            table: "platform_session",
            column: "token_hash",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_platform_session_user_id",
            table: "platform_session",
            column: "user_id");

        // Lo que nosotros le hicimos a un negocio se queda escrito: ni la API puede cambiarlo.
        RowSecurity.ProtectBusinessTables(migrationBuilder, "platform_action");
        migrationBuilder.Sql($"REVOKE UPDATE, DELETE ON platform_action FROM {RowSecurity.RuntimeRole};");
        RowSecurity.AllowRuntime(migrationBuilder, "platform_session");
        CrossBusinessFunctions.CreateForPlatform(migrationBuilder);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        CrossBusinessFunctions.DropForPlatform(migrationBuilder);

        migrationBuilder.DropTable(
            name: "platform_action");

        migrationBuilder.DropTable(
            name: "platform_session");

        migrationBuilder.DropCheckConstraint(
            name: "ck_business_practice",
            table: "business");

        migrationBuilder.DropColumn(
            name: "has_sample_prices",
            table: "business");

        migrationBuilder.DropColumn(
            name: "practice_ended_at",
            table: "business");
    }
}
