using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261230204804_StorefrontCovers : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<Guid>(
            name: "cover_id",
            table: "storefront",
            type: "uuid",
            nullable: true);

        migrationBuilder.CreateIndex(
            name: "ix_storefront_business_id_cover_id",
            table: "storefront",
            columns: new[] { "business_id", "cover_id" });

        migrationBuilder.AddForeignKey(
            name: "fk_storefront_photo_business_id_cover_id",
            table: "storefront",
            columns: new[] { "business_id", "cover_id" },
            principalTable: "photo",
            principalColumns: new[] { "business_id", "id" },
            onDelete: ReferentialAction.Restrict);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "fk_storefront_photo_business_id_cover_id",
            table: "storefront");

        migrationBuilder.DropIndex(
            name: "ix_storefront_business_id_cover_id",
            table: "storefront");

        migrationBuilder.DropColumn(
            name: "cover_id",
            table: "storefront");
    }
}
