using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261227200600_Supplies : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint(
            name: "ck_supply_unit",
            table: "supply");

        migrationBuilder.DropIndex(
            name: "ix_stock_movement_business_id_supply_id",
            table: "stock_movement");

        migrationBuilder.DropIndex(
            name: "ix_stock_alert_business_id_supply_id",
            table: "stock_alert");

        migrationBuilder.DropIndex(
            name: "ix_shopping_item_business_id_supply_id",
            table: "shopping_item");

        migrationBuilder.DropIndex(
            name: "ix_recipe_line_business_id_product_id",
            table: "recipe_line");

        migrationBuilder.DropColumn(
            name: "paid_from_drawer",
            table: "purchase");

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "cleared_at",
            table: "stock_alert",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<decimal>(
            name: "reserved",
            table: "stock_alert",
            type: "numeric(12,3)",
            precision: 12,
            scale: 3,
            nullable: false,
            defaultValue: 0m);

        migrationBuilder.AddColumn<Guid>(
            name: "staff_member_id",
            table: "purchase",
            type: "uuid",
            nullable: false,
            defaultValue: new Guid("00000000-0000-0000-0000-000000000000"));

        migrationBuilder.AddCheckConstraint(
            name: "ck_supply_unit",
            table: "supply",
            sql: "unit IN ('piece', 'gram', 'milliliter')");

        migrationBuilder.CreateIndex(
            name: "ix_stock_movement_business_id_supply_id_created_at",
            table: "stock_movement",
            columns: new[] { "business_id", "supply_id", "created_at" });

        migrationBuilder.CreateIndex(
            name: "ix_stock_alert_only_one_current",
            table: "stock_alert",
            columns: new[] { "business_id", "supply_id" },
            unique: true,
            filter: "cleared_at IS NULL");

        migrationBuilder.CreateIndex(
            name: "ix_shopping_item_only_one_pending",
            table: "shopping_item",
            columns: new[] { "business_id", "supply_id" },
            unique: true,
            filter: "done_at IS NULL");

        migrationBuilder.CreateIndex(
            name: "ix_recipe_line_business_id_product_id_option_item_id_supply_id",
            table: "recipe_line",
            columns: new[] { "business_id", "product_id", "option_item_id", "supply_id" },
            unique: true)
            .Annotation("Npgsql:NullsDistinct", false);

        migrationBuilder.CreateIndex(
            name: "ix_purchase_business_id_created_at",
            table: "purchase",
            columns: new[] { "business_id", "created_at" });

        migrationBuilder.CreateIndex(
            name: "ix_purchase_business_id_staff_member_id",
            table: "purchase",
            columns: new[] { "business_id", "staff_member_id" });

        migrationBuilder.AddForeignKey(
            name: "fk_purchase_staff_member_business_id_staff_member_id",
            table: "purchase",
            columns: new[] { "business_id", "staff_member_id" },
            principalTable: "staff_member",
            principalColumns: new[] { "business_id", "id" },
            onDelete: ReferentialAction.Restrict);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "fk_purchase_staff_member_business_id_staff_member_id",
            table: "purchase");

        migrationBuilder.DropCheckConstraint(
            name: "ck_supply_unit",
            table: "supply");

        migrationBuilder.DropIndex(
            name: "ix_stock_movement_business_id_supply_id_created_at",
            table: "stock_movement");

        migrationBuilder.DropIndex(
            name: "ix_stock_alert_only_one_current",
            table: "stock_alert");

        migrationBuilder.DropIndex(
            name: "ix_shopping_item_only_one_pending",
            table: "shopping_item");

        migrationBuilder.DropIndex(
            name: "ix_recipe_line_business_id_product_id_option_item_id_supply_id",
            table: "recipe_line");

        migrationBuilder.DropIndex(
            name: "ix_purchase_business_id_created_at",
            table: "purchase");

        migrationBuilder.DropIndex(
            name: "ix_purchase_business_id_staff_member_id",
            table: "purchase");

        migrationBuilder.DropColumn(
            name: "cleared_at",
            table: "stock_alert");

        migrationBuilder.DropColumn(
            name: "reserved",
            table: "stock_alert");

        migrationBuilder.DropColumn(
            name: "staff_member_id",
            table: "purchase");

        migrationBuilder.AddColumn<bool>(
            name: "paid_from_drawer",
            table: "purchase",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddCheckConstraint(
            name: "ck_supply_unit",
            table: "supply",
            sql: "unit IN ('piece', 'gram', 'kilogram', 'milliliter', 'liter')");

        migrationBuilder.CreateIndex(
            name: "ix_stock_movement_business_id_supply_id",
            table: "stock_movement",
            columns: new[] { "business_id", "supply_id" });

        migrationBuilder.CreateIndex(
            name: "ix_stock_alert_business_id_supply_id",
            table: "stock_alert",
            columns: new[] { "business_id", "supply_id" });

        migrationBuilder.CreateIndex(
            name: "ix_shopping_item_business_id_supply_id",
            table: "shopping_item",
            columns: new[] { "business_id", "supply_id" });

        migrationBuilder.CreateIndex(
            name: "ix_recipe_line_business_id_product_id",
            table: "recipe_line",
            columns: new[] { "business_id", "product_id" });
    }
}
