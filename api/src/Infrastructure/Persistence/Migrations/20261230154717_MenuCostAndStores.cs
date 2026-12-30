using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261230154717_MenuCostAndStores : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "address",
            table: "supplier",
            type: "text",
            nullable: true);

        // Hasta hoy solo se podían anotar los que vienen al negocio.
        migrationBuilder.AddColumn<string>(
            name: "kind",
            table: "supplier",
            type: "text",
            nullable: false,
            defaultValue: "visits");

        migrationBuilder.AddColumn<string>(
            name: "note",
            table: "supplier",
            type: "text",
            nullable: true);

        migrationBuilder.AddColumn<decimal>(
            name: "cost",
            table: "product",
            type: "numeric(10,2)",
            precision: 10,
            scale: 2,
            nullable: true);

        migrationBuilder.AddCheckConstraint(
            name: "ck_supplier_kind",
            table: "supplier",
            sql: "kind IN ('visits', 'store')");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint(
            name: "ck_supplier_kind",
            table: "supplier");

        migrationBuilder.DropColumn(
            name: "address",
            table: "supplier");

        migrationBuilder.DropColumn(
            name: "kind",
            table: "supplier");

        migrationBuilder.DropColumn(
            name: "note",
            table: "supplier");

        migrationBuilder.DropColumn(
            name: "cost",
            table: "product");
    }
}
