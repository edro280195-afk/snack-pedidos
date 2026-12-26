using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261226213852_CashTransparency : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "ix_device_only_one_counter",
            table: "device");

        migrationBuilder.AddColumn<bool>(
            name: "can_run_sales_day",
            table: "staff_member",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<Guid>(
            name: "closed_device_id",
            table: "sales_day",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "closed_signed_in",
            table: "sales_day",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "opened_device_id",
            table: "sales_day",
            type: "uuid",
            nullable: false);

        migrationBuilder.AddColumn<bool>(
            name: "opened_signed_in",
            table: "sales_day",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<bool>(
            name: "signed_in",
            table: "payment",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<Guid>(
            name: "device_id",
            table: "cash_movement",
            type: "uuid",
            nullable: false);

        migrationBuilder.AddColumn<bool>(
            name: "signed_in",
            table: "cash_movement",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.CreateIndex(
            name: "ix_sales_day_business_id_closed_device_id",
            table: "sales_day",
            columns: new[] { "business_id", "closed_device_id" });

        migrationBuilder.CreateIndex(
            name: "ix_sales_day_business_id_opened_device_id",
            table: "sales_day",
            columns: new[] { "business_id", "opened_device_id" });

        migrationBuilder.CreateIndex(
            name: "ix_cash_movement_business_id_device_id",
            table: "cash_movement",
            columns: new[] { "business_id", "device_id" });

        migrationBuilder.AddForeignKey(
            name: "fk_cash_movement_device_business_id_device_id",
            table: "cash_movement",
            columns: new[] { "business_id", "device_id" },
            principalTable: "device",
            principalColumns: new[] { "business_id", "id" },
            onDelete: ReferentialAction.Restrict);

        migrationBuilder.AddForeignKey(
            name: "fk_sales_day_device_business_id_closed_device_id",
            table: "sales_day",
            columns: new[] { "business_id", "closed_device_id" },
            principalTable: "device",
            principalColumns: new[] { "business_id", "id" },
            onDelete: ReferentialAction.Restrict);

        migrationBuilder.AddForeignKey(
            name: "fk_sales_day_device_business_id_opened_device_id",
            table: "sales_day",
            columns: new[] { "business_id", "opened_device_id" },
            principalTable: "device",
            principalColumns: new[] { "business_id", "id" },
            onDelete: ReferentialAction.Restrict);

        ClosedDayProtection.Add(migrationBuilder);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        ClosedDayProtection.Remove(migrationBuilder);

        migrationBuilder.DropForeignKey(
            name: "fk_cash_movement_device_business_id_device_id",
            table: "cash_movement");

        migrationBuilder.DropForeignKey(
            name: "fk_sales_day_device_business_id_closed_device_id",
            table: "sales_day");

        migrationBuilder.DropForeignKey(
            name: "fk_sales_day_device_business_id_opened_device_id",
            table: "sales_day");

        migrationBuilder.DropIndex(
            name: "ix_sales_day_business_id_closed_device_id",
            table: "sales_day");

        migrationBuilder.DropIndex(
            name: "ix_sales_day_business_id_opened_device_id",
            table: "sales_day");

        migrationBuilder.DropIndex(
            name: "ix_cash_movement_business_id_device_id",
            table: "cash_movement");

        migrationBuilder.DropColumn(
            name: "can_run_sales_day",
            table: "staff_member");

        migrationBuilder.DropColumn(
            name: "closed_device_id",
            table: "sales_day");

        migrationBuilder.DropColumn(
            name: "closed_signed_in",
            table: "sales_day");

        migrationBuilder.DropColumn(
            name: "opened_device_id",
            table: "sales_day");

        migrationBuilder.DropColumn(
            name: "opened_signed_in",
            table: "sales_day");

        migrationBuilder.DropColumn(
            name: "signed_in",
            table: "payment");

        migrationBuilder.DropColumn(
            name: "device_id",
            table: "cash_movement");

        migrationBuilder.DropColumn(
            name: "signed_in",
            table: "cash_movement");

        migrationBuilder.CreateIndex(
            name: "ix_device_only_one_counter",
            table: "device",
            column: "business_id",
            unique: true,
            filter: "role = 'counter' AND revoked_at IS NULL");
    }
}
