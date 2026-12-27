using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261227063933_CustomerPages : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "sealed_token",
            table: "visitor_link",
            type: "text",
            nullable: true);

        CrossBusinessFunctions.CreateForCustomers(migrationBuilder);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        CrossBusinessFunctions.DropForCustomers(migrationBuilder);

        migrationBuilder.DropColumn(
            name: "sealed_token",
            table: "visitor_link");
    }
}
