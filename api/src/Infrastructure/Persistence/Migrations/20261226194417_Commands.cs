using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261226194417_Commands : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "voided_at",
            table: "payment",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<int>(
            name: "sort_order",
            table: "order_item_option",
            type: "integer",
            nullable: false,
            defaultValue: 0);

        migrationBuilder.AddColumn<int>(
            name: "sort_order",
            table: "order_item",
            type: "integer",
            nullable: false,
            defaultValue: 0);

        migrationBuilder.AddColumn<decimal>(
            name: "balance",
            table: "customer_order",
            type: "numeric(10,2)",
            precision: 10,
            scale: 2,
            nullable: false,
            defaultValue: 0m);

        migrationBuilder.CreateIndex(
            name: "ix_device_only_one_counter",
            table: "device",
            column: "business_id",
            unique: true,
            filter: "role = 'counter' AND revoked_at IS NULL");

        migrationBuilder.CreateIndex(
            name: "ix_customer_order_with_balance",
            table: "customer_order",
            column: "business_id",
            filter: "balance <> 0");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "ix_device_only_one_counter",
            table: "device");

        migrationBuilder.DropIndex(
            name: "ix_customer_order_with_balance",
            table: "customer_order");

        migrationBuilder.DropColumn(
            name: "voided_at",
            table: "payment");

        migrationBuilder.DropColumn(
            name: "sort_order",
            table: "order_item_option");

        migrationBuilder.DropColumn(
            name: "sort_order",
            table: "order_item");

        migrationBuilder.DropColumn(
            name: "balance",
            table: "customer_order");
    }
}
