using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261230191727_Storefronts : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "storefront",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                listed = table.Column<bool>(type: "boolean", nullable: false),
                address = table.Column<string>(type: "text", nullable: false),
                state = table.Column<string>(type: "text", nullable: false),
                city = table.Column<string>(type: "text", nullable: false),
                latitude = table.Column<decimal>(type: "numeric(9,6)", precision: 9, scale: 6, nullable: false),
                longitude = table.Column<decimal>(type: "numeric(9,6)", precision: 9, scale: 6, nullable: false),
                phone = table.Column<string>(type: "text", nullable: true),
                updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_storefront", x => x.id);
                table.ForeignKey(
                    name: "fk_storefront_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name: "ix_storefront_business_id",
            table: "storefront",
            column: "business_id",
            unique: true);

        RowSecurity.ProtectBusinessTables(migrationBuilder, "storefront");
        CrossBusinessFunctions.CreateForDirectory(migrationBuilder);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        CrossBusinessFunctions.DropForDirectory(migrationBuilder);

        migrationBuilder.DropTable(
            name: "storefront");
    }
}
