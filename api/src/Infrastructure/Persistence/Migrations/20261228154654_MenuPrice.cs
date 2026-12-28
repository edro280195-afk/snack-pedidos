using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261228154654_MenuPrice : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<decimal>(
            name: "menu_price",
            table: "order_item",
            type: "numeric(10,2)",
            precision: 10,
            scale: 2,
            nullable: true);

        migrationBuilder.AddCheckConstraint(
            name: "ck_order_item_menu_price_positive",
            table: "order_item",
            sql: "menu_price >= 0");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint(
            name: "ck_order_item_menu_price_positive",
            table: "order_item");

        migrationBuilder.DropColumn(
            name: "menu_price",
            table: "order_item");
    }
}
