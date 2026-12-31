using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261231185555_CounterAlerts : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "alert_token",
            table: "device",
            type: "text",
            nullable: true);

        migrationBuilder.AddCheckConstraint(
            name: "ck_device_alert_token_counter",
            table: "device",
            sql: "alert_token IS NULL OR (role = 'counter' AND revoked_at IS NULL)");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint(
            name: "ck_device_alert_token_counter",
            table: "device");

        migrationBuilder.DropColumn(
            name: "alert_token",
            table: "device");
    }
}
