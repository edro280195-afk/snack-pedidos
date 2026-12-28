using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261228044010_StoreLogo : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "logo_key",
            table: "business");

        migrationBuilder.AddColumn<Guid>(
            name: "logo_id",
            table: "business",
            type: "uuid",
            nullable: true);

        migrationBuilder.CreateIndex(
            name: "ix_business_id_logo_id",
            table: "business",
            columns: new[] { "id", "logo_id" });

        migrationBuilder.AddForeignKey(
            name: "fk_business_photo_id_logo_id",
            table: "business",
            columns: new[] { "id", "logo_id" },
            principalTable: "photo",
            principalColumns: new[] { "business_id", "id" },
            onDelete: ReferentialAction.Restrict);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "fk_business_photo_id_logo_id",
            table: "business");

        migrationBuilder.DropIndex(
            name: "ix_business_id_logo_id",
            table: "business");

        migrationBuilder.DropColumn(
            name: "logo_id",
            table: "business");

        migrationBuilder.AddColumn<string>(
            name: "logo_key",
            table: "business",
            type: "text",
            nullable: true);
    }
}
