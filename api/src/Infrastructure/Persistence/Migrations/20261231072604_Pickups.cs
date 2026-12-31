using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261231072604_Pickups : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "takes_orders",
            table: "storefront",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "promised_at",
            table: "customer_order",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "source",
            table: "customer_order",
            type: "text",
            nullable: false,
            defaultValue: "counter");

        migrationBuilder.CreateTable(
            name: "customer_block",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                visitor_id = table.Column<Guid>(type: "uuid", nullable: true),
                phone_hash = table.Column<string>(type: "text", nullable: false),
                customer_name = table.Column<string>(type: "text", nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                created_by = table.Column<Guid>(type: "uuid", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_customer_block", x => x.id);
                table.ForeignKey(
                    name: "fk_customer_block_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_customer_block_staff_member_business_id_created_by",
                    columns: x => new { x.business_id, x.created_by },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_customer_block_visitor_business_id_visitor_id",
                    columns: x => new { x.business_id, x.visitor_id },
                    principalTable: "visitor",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "pickup_request",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                sales_day_id = table.Column<Guid>(type: "uuid", nullable: false),
                visitor_id = table.Column<Guid>(type: "uuid", nullable: true),
                public_token = table.Column<string>(type: "text", nullable: false),
                customer_name = table.Column<string>(type: "text", nullable: true),
                phone = table.Column<string>(type: "text", nullable: true),
                phone_hash = table.Column<string>(type: "text", nullable: false),
                items = table.Column<string>(type: "jsonb", nullable: false),
                total = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                status = table.Column<string>(type: "text", nullable: false),
                reject_reason = table.Column<string>(type: "text", nullable: true),
                promised_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                resolved_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                resolved_by = table.Column<Guid>(type: "uuid", nullable: true),
                notified_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_pickup_request", x => x.id);
                table.CheckConstraint("ck_pickup_request_status", "status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled')");
                table.ForeignKey(
                    name: "fk_pickup_request_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_pickup_request_sales_day_business_id_sales_day_id",
                    columns: x => new { x.business_id, x.sales_day_id },
                    principalTable: "sales_day",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_pickup_request_staff_member_business_id_resolved_by",
                    columns: x => new { x.business_id, x.resolved_by },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_pickup_request_visitor_business_id_visitor_id",
                    columns: x => new { x.business_id, x.visitor_id },
                    principalTable: "visitor",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.AddCheckConstraint(
            name: "ck_customer_order_source",
            table: "customer_order",
            sql: "source IN ('counter', 'customer')");

        migrationBuilder.CreateIndex(
            name: "ix_customer_block_business_id_created_by",
            table: "customer_block",
            columns: new[] { "business_id", "created_by" });

        migrationBuilder.CreateIndex(
            name: "ix_customer_block_business_id_phone_hash",
            table: "customer_block",
            columns: new[] { "business_id", "phone_hash" });

        migrationBuilder.CreateIndex(
            name: "ix_customer_block_business_id_visitor_id",
            table: "customer_block",
            columns: new[] { "business_id", "visitor_id" });

        migrationBuilder.CreateIndex(
            name: "ix_pickup_request_business_id_phone_hash",
            table: "pickup_request",
            columns: new[] { "business_id", "phone_hash" });

        migrationBuilder.CreateIndex(
            name: "ix_pickup_request_business_id_public_token",
            table: "pickup_request",
            columns: new[] { "business_id", "public_token" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_pickup_request_business_id_resolved_by",
            table: "pickup_request",
            columns: new[] { "business_id", "resolved_by" });

        migrationBuilder.CreateIndex(
            name: "ix_pickup_request_business_id_sales_day_id",
            table: "pickup_request",
            columns: new[] { "business_id", "sales_day_id" });

        migrationBuilder.CreateIndex(
            name: "ix_pickup_request_business_id_status",
            table: "pickup_request",
            columns: new[] { "business_id", "status" });

        migrationBuilder.CreateIndex(
            name: "ix_pickup_request_business_id_visitor_id",
            table: "pickup_request",
            columns: new[] { "business_id", "visitor_id" });

        RowSecurity.ProtectBusinessTables(migrationBuilder, "customer_block", "pickup_request");
        CrossBusinessFunctions.CreateForPickups(migrationBuilder);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        CrossBusinessFunctions.DropForPickups(migrationBuilder);

        migrationBuilder.DropTable(
            name: "customer_block");

        migrationBuilder.DropTable(
            name: "pickup_request");

        migrationBuilder.DropCheckConstraint(
            name: "ck_customer_order_source",
            table: "customer_order");

        migrationBuilder.DropColumn(
            name: "takes_orders",
            table: "storefront");

        migrationBuilder.DropColumn(
            name: "promised_at",
            table: "customer_order");

        migrationBuilder.DropColumn(
            name: "source",
            table: "customer_order");
    }
}
