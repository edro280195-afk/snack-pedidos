using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261226174443_InitialModel : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "app_user",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                username = table.Column<string>(type: "text", nullable: false),
                password_hash = table.Column<string>(type: "text", nullable: false),
                must_change_password = table.Column<bool>(type: "boolean", nullable: false),
                is_platform_admin = table.Column<bool>(type: "boolean", nullable: false),
                failed_attempts = table.Column<int>(type: "integer", nullable: false),
                locked_until = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_app_user", x => x.id);
                table.CheckConstraint("ck_app_user_username_lower", "username = lower(username)");
            });

        migrationBuilder.CreateTable(
            name: "business",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                name = table.Column<string>(type: "text", nullable: false),
                slug = table.Column<string>(type: "text", nullable: false),
                logo_key = table.Column<string>(type: "text", nullable: true),
                timezone = table.Column<string>(type: "text", nullable: false),
                late_minutes = table.Column<int>(type: "integer", nullable: false),
                show_names_on_tv = table.Column<bool>(type: "boolean", nullable: false),
                allow_customer_addons = table.Column<bool>(type: "boolean", nullable: false),
                pin_enabled = table.Column<bool>(type: "boolean", nullable: false),
                cashier_can_refund = table.Column<bool>(type: "boolean", nullable: false),
                cashier_sees_difference = table.Column<bool>(type: "boolean", nullable: false),
                revision = table.Column<long>(type: "bigint", nullable: false),
                catalog_revision = table.Column<long>(type: "bigint", nullable: false),
                plan_status = table.Column<string>(type: "text", nullable: false),
                trial_started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                trial_ends_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                paid_until = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                vapid_public_key = table.Column<string>(type: "text", nullable: false),
                vapid_private_key_encrypted = table.Column<string>(type: "text", nullable: false),
                onboarding_step = table.Column<int>(type: "integer", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_business", x => x.id);
                table.CheckConstraint("ck_business_late_minutes_positive", "late_minutes > 0");
                table.CheckConstraint("ck_business_plan_status", "plan_status IN ('practice', 'trial', 'active', 'past_due', 'suspended')");
                table.CheckConstraint("ck_business_slug_format", "slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'");
            });

        migrationBuilder.CreateTable(
            name: "password_reset",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                user_id = table.Column<Guid>(type: "uuid", nullable: false),
                token_hash = table.Column<string>(type: "text", nullable: false),
                expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                used_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_password_reset", x => x.id);
                table.ForeignKey(
                    name: "fk_password_reset_app_user_user_id",
                    column: x => x.user_id,
                    principalTable: "app_user",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "business_hours",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                weekday = table.Column<short>(type: "smallint", nullable: false),
                opens_at = table.Column<TimeOnly>(type: "time without time zone", nullable: false),
                closes_at = table.Column<TimeOnly>(type: "time without time zone", nullable: false),
                closes_next_day = table.Column<bool>(type: "boolean", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_business_hours", x => x.id);
                table.CheckConstraint("ck_business_hours_weekday", "weekday BETWEEN 0 AND 6");
                table.ForeignKey(
                    name: "fk_business_hours_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "category",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                name = table.Column<string>(type: "text", nullable: false),
                art_key = table.Column<string>(type: "text", nullable: false),
                sort_order = table.Column<int>(type: "integer", nullable: false),
                active = table.Column<bool>(type: "boolean", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_category", x => x.id);
                table.UniqueConstraint("ak_category_business_id_id", x => new { x.business_id, x.id });
                table.ForeignKey(
                    name: "fk_category_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "device",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                name = table.Column<string>(type: "text", nullable: false),
                role = table.Column<string>(type: "text", nullable: false),
                token_hash = table.Column<string>(type: "text", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                last_seen_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                revoked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_device", x => x.id);
                table.UniqueConstraint("ak_device_business_id_id", x => new { x.business_id, x.id });
                table.CheckConstraint("ck_device_role", "role IN ('counter', 'kitchen', 'tv', 'admin')");
                table.ForeignKey(
                    name: "fk_device_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "option_group",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                name = table.Column<string>(type: "text", nullable: false),
                min_select = table.Column<int>(type: "integer", nullable: false),
                max_select = table.Column<int>(type: "integer", nullable: false),
                kind = table.Column<string>(type: "text", nullable: false),
                active = table.Column<bool>(type: "boolean", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_option_group", x => x.id);
                table.UniqueConstraint("ak_option_group_business_id_id", x => new { x.business_id, x.id });
                table.CheckConstraint("ck_option_group_kind", "kind IN ('choice', 'extra', 'remove')");
                table.CheckConstraint("ck_option_group_limits", "min_select >= 0 AND max_select >= 1 AND max_select >= min_select");
                table.ForeignKey(
                    name: "fk_option_group_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "photo",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                status = table.Column<string>(type: "text", nullable: false),
                content_hash = table.Column<string>(type: "text", nullable: true),
                dominant_color = table.Column<string>(type: "text", nullable: true),
                width = table.Column<int>(type: "integer", nullable: true),
                height = table.Column<int>(type: "integer", nullable: true),
                reject_reason = table.Column<string>(type: "text", nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_photo", x => x.id);
                table.UniqueConstraint("ak_photo_business_id_id", x => new { x.business_id, x.id });
                table.CheckConstraint("ck_photo_status", "status IN ('uploading', 'ready', 'rejected')");
                table.ForeignKey(
                    name: "fk_photo_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "special_day",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                date = table.Column<DateOnly>(type: "date", nullable: false),
                closed = table.Column<bool>(type: "boolean", nullable: false),
                opens_at = table.Column<TimeOnly>(type: "time without time zone", nullable: true),
                closes_at = table.Column<TimeOnly>(type: "time without time zone", nullable: true),
                closes_next_day = table.Column<bool>(type: "boolean", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_special_day", x => x.id);
                table.ForeignKey(
                    name: "fk_special_day_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "staff_member",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                user_id = table.Column<Guid>(type: "uuid", nullable: true),
                name = table.Column<string>(type: "text", nullable: false),
                photo_key = table.Column<string>(type: "text", nullable: true),
                color = table.Column<string>(type: "text", nullable: true),
                role = table.Column<string>(type: "text", nullable: false),
                pin_hash = table.Column<string>(type: "text", nullable: true),
                active = table.Column<bool>(type: "boolean", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_staff_member", x => x.id);
                table.UniqueConstraint("ak_staff_member_business_id_id", x => new { x.business_id, x.id });
                table.CheckConstraint("ck_staff_member_role", "role IN ('owner', 'manager', 'cashier', 'kitchen')");
                table.ForeignKey(
                    name: "fk_staff_member_app_user_user_id",
                    column: x => x.user_id,
                    principalTable: "app_user",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_staff_member_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "supplier",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                name = table.Column<string>(type: "text", nullable: false),
                contact_name = table.Column<string>(type: "text", nullable: true),
                phone = table.Column<string>(type: "text", nullable: true),
                visit_days = table.Column<int[]>(type: "integer[]", nullable: false),
                active = table.Column<bool>(type: "boolean", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_supplier", x => x.id);
                table.UniqueConstraint("ak_supplier_business_id_id", x => new { x.business_id, x.id });
                table.ForeignKey(
                    name: "fk_supplier_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "supply",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                name = table.Column<string>(type: "text", nullable: false),
                unit = table.Column<string>(type: "text", nullable: false),
                purchase_unit_name = table.Column<string>(type: "text", nullable: true),
                purchase_unit_quantity = table.Column<decimal>(type: "numeric(12,3)", precision: 12, scale: 3, nullable: true),
                estimated_stock = table.Column<decimal>(type: "numeric(12,3)", precision: 12, scale: 3, nullable: false),
                min_stock = table.Column<decimal>(type: "numeric(12,3)", precision: 12, scale: 3, nullable: false),
                last_counted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                active = table.Column<bool>(type: "boolean", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_supply", x => x.id);
                table.UniqueConstraint("ak_supply_business_id_id", x => new { x.business_id, x.id });
                table.CheckConstraint("ck_supply_unit", "unit IN ('piece', 'gram', 'kilogram', 'milliliter', 'liter')");
                table.ForeignKey(
                    name: "fk_supply_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "visitor",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                token_hash = table.Column<string>(type: "text", nullable: false),
                last_seen_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_visitor", x => x.id);
                table.UniqueConstraint("ak_visitor_business_id_id", x => new { x.business_id, x.id });
                table.ForeignKey(
                    name: "fk_visitor_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "connectivity_event",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                device_id = table.Column<Guid>(type: "uuid", nullable: false),
                went_offline_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                came_back_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                pending_commands = table.Column<int>(type: "integer", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_connectivity_event", x => x.id);
                table.ForeignKey(
                    name: "fk_connectivity_event_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_connectivity_event_device_business_id_device_id",
                    columns: x => new { x.business_id, x.device_id },
                    principalTable: "device",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "pairing_request",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: true),
                code_hash = table.Column<string>(type: "text", nullable: false),
                expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                approved_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                device_id = table.Column<Guid>(type: "uuid", nullable: true),
                attempts = table.Column<int>(type: "integer", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_pairing_request", x => x.id);
                table.ForeignKey(
                    name: "fk_pairing_request_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_pairing_request_device_business_id_device_id",
                    columns: x => new { x.business_id, x.device_id },
                    principalTable: "device",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "option_item",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                option_group_id = table.Column<Guid>(type: "uuid", nullable: false),
                name = table.Column<string>(type: "text", nullable: false),
                price_delta = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                is_default = table.Column<bool>(type: "boolean", nullable: false),
                sort_order = table.Column<int>(type: "integer", nullable: false),
                active = table.Column<bool>(type: "boolean", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_option_item", x => x.id);
                table.UniqueConstraint("ak_option_item_business_id_id", x => new { x.business_id, x.id });
                table.ForeignKey(
                    name: "fk_option_item_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_option_item_option_group_business_id_option_group_id",
                    columns: x => new { x.business_id, x.option_group_id },
                    principalTable: "option_group",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "product",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                category_id = table.Column<Guid>(type: "uuid", nullable: false),
                name = table.Column<string>(type: "text", nullable: false),
                base_price = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                photo_id = table.Column<Guid>(type: "uuid", nullable: true),
                available = table.Column<bool>(type: "boolean", nullable: false),
                active = table.Column<bool>(type: "boolean", nullable: false),
                sort_order = table.Column<int>(type: "integer", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_product", x => x.id);
                table.UniqueConstraint("ak_product_business_id_id", x => new { x.business_id, x.id });
                table.CheckConstraint("ck_product_base_price_positive", "base_price >= 0");
                table.ForeignKey(
                    name: "fk_product_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_product_category_business_id_category_id",
                    columns: x => new { x.business_id, x.category_id },
                    principalTable: "category",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_product_photo_business_id_photo_id",
                    columns: x => new { x.business_id, x.photo_id },
                    principalTable: "photo",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "attendance",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                staff_member_id = table.Column<Guid>(type: "uuid", nullable: false),
                check_in_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                check_out_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                corrected_by = table.Column<Guid>(type: "uuid", nullable: true),
                previous_value = table.Column<string>(type: "jsonb", nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_attendance", x => x.id);
                table.CheckConstraint("ck_attendance_order", "check_out_at IS NULL OR check_out_at >= check_in_at");
                table.ForeignKey(
                    name: "fk_attendance_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_attendance_staff_member_business_id_corrected_by",
                    columns: x => new { x.business_id, x.corrected_by },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_attendance_staff_member_business_id_staff_member_id",
                    columns: x => new { x.business_id, x.staff_member_id },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "processed_command",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                command_id = table.Column<Guid>(type: "uuid", nullable: false),
                device_id = table.Column<Guid>(type: "uuid", nullable: true),
                staff_member_id = table.Column<Guid>(type: "uuid", nullable: true),
                type = table.Column<string>(type: "text", nullable: false),
                occurred_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                result = table.Column<string>(type: "jsonb", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_processed_command", x => x.id);
                table.ForeignKey(
                    name: "fk_processed_command_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_processed_command_device_business_id_device_id",
                    columns: x => new { x.business_id, x.device_id },
                    principalTable: "device",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_processed_command_staff_member_business_id_staff_member_id",
                    columns: x => new { x.business_id, x.staff_member_id },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "sales_day",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                label_date = table.Column<DateOnly>(type: "date", nullable: false),
                sequence = table.Column<int>(type: "integer", nullable: false),
                opened_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                opened_by = table.Column<Guid>(type: "uuid", nullable: false),
                opening_cash = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                closed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                closed_by = table.Column<Guid>(type: "uuid", nullable: true),
                expected_cash = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: true),
                counted_cash = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: true),
                expected_card = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: true),
                counted_card = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: true),
                expected_transfer = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: true),
                counted_transfer = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: true),
                difference_reason = table.Column<string>(type: "text", nullable: true),
                left_for_next = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: true),
                is_practice = table.Column<bool>(type: "boolean", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_sales_day", x => x.id);
                table.UniqueConstraint("ak_sales_day_business_id_id", x => new { x.business_id, x.id });
                table.CheckConstraint("ck_sales_day_opening_cash_positive", "opening_cash >= 0");
                table.ForeignKey(
                    name: "fk_sales_day_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_sales_day_staff_member_business_id_closed_by",
                    columns: x => new { x.business_id, x.closed_by },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_sales_day_staff_member_business_id_opened_by",
                    columns: x => new { x.business_id, x.opened_by },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "staff_shift",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                staff_member_id = table.Column<Guid>(type: "uuid", nullable: false),
                starts_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                ends_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_staff_shift", x => x.id);
                table.CheckConstraint("ck_staff_shift_order", "ends_at > starts_at");
                table.ForeignKey(
                    name: "fk_staff_shift_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_staff_shift_staff_member_business_id_staff_member_id",
                    columns: x => new { x.business_id, x.staff_member_id },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "user_session",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                user_id = table.Column<Guid>(type: "uuid", nullable: true),
                staff_member_id = table.Column<Guid>(type: "uuid", nullable: false),
                token_hash = table.Column<string>(type: "text", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                revoked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_user_session", x => x.id);
                table.ForeignKey(
                    name: "fk_user_session_app_user_user_id",
                    column: x => x.user_id,
                    principalTable: "app_user",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_user_session_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_user_session_staff_member_business_id_staff_member_id",
                    columns: x => new { x.business_id, x.staff_member_id },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "shopping_item",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                supply_id = table.Column<Guid>(type: "uuid", nullable: false),
                supplier_id = table.Column<Guid>(type: "uuid", nullable: true),
                quantity = table.Column<decimal>(type: "numeric(12,3)", precision: 12, scale: 3, nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                done_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_shopping_item", x => x.id);
                table.ForeignKey(
                    name: "fk_shopping_item_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_shopping_item_supplier_business_id_supplier_id",
                    columns: x => new { x.business_id, x.supplier_id },
                    principalTable: "supplier",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_shopping_item_supply_business_id_supply_id",
                    columns: x => new { x.business_id, x.supply_id },
                    principalTable: "supply",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "stock_alert",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                supply_id = table.Column<Guid>(type: "uuid", nullable: false),
                level = table.Column<string>(type: "text", nullable: false),
                estimated = table.Column<decimal>(type: "numeric(12,3)", precision: 12, scale: 3, nullable: false),
                state = table.Column<string>(type: "text", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                resolved_by = table.Column<Guid>(type: "uuid", nullable: true),
                resolved_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_stock_alert", x => x.id);
                table.CheckConstraint("ck_stock_alert_level", "level IN ('low', 'out')");
                table.CheckConstraint("ck_stock_alert_state", "state IN ('open', 'confirmed', 'counted', 'snoozed')");
                table.ForeignKey(
                    name: "fk_stock_alert_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_stock_alert_staff_member_business_id_resolved_by",
                    columns: x => new { x.business_id, x.resolved_by },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_stock_alert_supply_business_id_supply_id",
                    columns: x => new { x.business_id, x.supply_id },
                    principalTable: "supply",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "supplier_supply",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                supplier_id = table.Column<Guid>(type: "uuid", nullable: false),
                supply_id = table.Column<Guid>(type: "uuid", nullable: false),
                last_price = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_supplier_supply", x => x.id);
                table.ForeignKey(
                    name: "fk_supplier_supply_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_supplier_supply_supplier_business_id_supplier_id",
                    columns: x => new { x.business_id, x.supplier_id },
                    principalTable: "supplier",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_supplier_supply_supply_business_id_supply_id",
                    columns: x => new { x.business_id, x.supply_id },
                    principalTable: "supply",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "push_subscription",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                visitor_id = table.Column<Guid>(type: "uuid", nullable: false),
                endpoint = table.Column<string>(type: "text", nullable: false),
                p256dh = table.Column<string>(type: "text", nullable: false),
                auth = table.Column<string>(type: "text", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                last_success_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                disabled_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_push_subscription", x => x.id);
                table.UniqueConstraint("ak_push_subscription_business_id_id", x => new { x.business_id, x.id });
                table.ForeignKey(
                    name: "fk_push_subscription_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_push_subscription_visitor_business_id_visitor_id",
                    columns: x => new { x.business_id, x.visitor_id },
                    principalTable: "visitor",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "visitor_link",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                visitor_id = table.Column<Guid>(type: "uuid", nullable: false),
                code_hash = table.Column<string>(type: "text", nullable: false),
                expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                used_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_visitor_link", x => x.id);
                table.ForeignKey(
                    name: "fk_visitor_link_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_visitor_link_visitor_business_id_visitor_id",
                    columns: x => new { x.business_id, x.visitor_id },
                    principalTable: "visitor",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "product_option_group",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                product_id = table.Column<Guid>(type: "uuid", nullable: false),
                option_group_id = table.Column<Guid>(type: "uuid", nullable: false),
                sort_order = table.Column<int>(type: "integer", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_product_option_group", x => x.id);
                table.ForeignKey(
                    name: "fk_product_option_group_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_product_option_group_option_group_business_id_option_group_",
                    columns: x => new { x.business_id, x.option_group_id },
                    principalTable: "option_group",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_product_option_group_product_business_id_product_id",
                    columns: x => new { x.business_id, x.product_id },
                    principalTable: "product",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "recipe_line",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                product_id = table.Column<Guid>(type: "uuid", nullable: true),
                option_item_id = table.Column<Guid>(type: "uuid", nullable: true),
                supply_id = table.Column<Guid>(type: "uuid", nullable: false),
                quantity = table.Column<decimal>(type: "numeric(12,3)", precision: 12, scale: 3, nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_recipe_line", x => x.id);
                table.CheckConstraint("ck_recipe_line_one_owner", "num_nonnulls(product_id, option_item_id) = 1");
                table.CheckConstraint("ck_recipe_line_quantity_positive", "quantity > 0");
                table.ForeignKey(
                    name: "fk_recipe_line_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_recipe_line_option_item_business_id_option_item_id",
                    columns: x => new { x.business_id, x.option_item_id },
                    principalTable: "option_item",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_recipe_line_product_business_id_product_id",
                    columns: x => new { x.business_id, x.product_id },
                    principalTable: "product",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_recipe_line_supply_business_id_supply_id",
                    columns: x => new { x.business_id, x.supply_id },
                    principalTable: "supply",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "cash_count",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                sales_day_id = table.Column<Guid>(type: "uuid", nullable: false),
                kind = table.Column<string>(type: "text", nullable: false),
                attempt = table.Column<int>(type: "integer", nullable: false),
                denomination = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                quantity = table.Column<int>(type: "integer", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_cash_count", x => x.id);
                table.CheckConstraint("ck_cash_count_kind", "kind IN ('opening', 'closing')");
                table.CheckConstraint("ck_cash_count_values", "denomination > 0 AND quantity >= 0");
                table.ForeignKey(
                    name: "fk_cash_count_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_cash_count_sales_day_business_id_sales_day_id",
                    columns: x => new { x.business_id, x.sales_day_id },
                    principalTable: "sales_day",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "cash_movement",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                sales_day_id = table.Column<Guid>(type: "uuid", nullable: false),
                kind = table.Column<string>(type: "text", nullable: false),
                reason = table.Column<string>(type: "text", nullable: false),
                amount = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                staff_member_id = table.Column<Guid>(type: "uuid", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_cash_movement", x => x.id);
                table.UniqueConstraint("ak_cash_movement_business_id_id", x => new { x.business_id, x.id });
                table.CheckConstraint("ck_cash_movement_amount_positive", "amount > 0");
                table.CheckConstraint("ck_cash_movement_kind", "kind IN ('in', 'out')");
                table.ForeignKey(
                    name: "fk_cash_movement_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_cash_movement_sales_day_business_id_sales_day_id",
                    columns: x => new { x.business_id, x.sales_day_id },
                    principalTable: "sales_day",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_cash_movement_staff_member_business_id_staff_member_id",
                    columns: x => new { x.business_id, x.staff_member_id },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "customer_order",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                sales_day_id = table.Column<Guid>(type: "uuid", nullable: false),
                folio = table.Column<int>(type: "integer", nullable: false),
                customer_name = table.Column<string>(type: "text", nullable: true),
                status = table.Column<string>(type: "text", nullable: false),
                public_token = table.Column<string>(type: "text", nullable: false),
                revision = table.Column<long>(type: "bigint", nullable: false),
                created_by = table.Column<Guid>(type: "uuid", nullable: false),
                cancel_reason = table.Column<string>(type: "text", nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                first_done_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                ready_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                delivered_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                cancelled_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                is_practice = table.Column<bool>(type: "boolean", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_customer_order", x => x.id);
                table.UniqueConstraint("ak_customer_order_business_id_id", x => new { x.business_id, x.id });
                table.CheckConstraint("ck_customer_order_folio_positive", "folio > 0");
                table.CheckConstraint("ck_customer_order_status", "status IN ('open', 'ready', 'delivered', 'cancelled')");
                table.ForeignKey(
                    name: "fk_customer_order_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_customer_order_sales_day_business_id_sales_day_id",
                    columns: x => new { x.business_id, x.sales_day_id },
                    principalTable: "sales_day",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_customer_order_staff_member_business_id_created_by",
                    columns: x => new { x.business_id, x.created_by },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "purchase",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                supplier_id = table.Column<Guid>(type: "uuid", nullable: true),
                total = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                paid_from_drawer = table.Column<bool>(type: "boolean", nullable: false),
                cash_movement_id = table.Column<Guid>(type: "uuid", nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_purchase", x => x.id);
                table.UniqueConstraint("ak_purchase_business_id_id", x => new { x.business_id, x.id });
                table.ForeignKey(
                    name: "fk_purchase_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_purchase_cash_movement_business_id_cash_movement_id",
                    columns: x => new { x.business_id, x.cash_movement_id },
                    principalTable: "cash_movement",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_purchase_supplier_business_id_supplier_id",
                    columns: x => new { x.business_id, x.supplier_id },
                    principalTable: "supplier",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "notice",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                order_id = table.Column<Guid>(type: "uuid", nullable: false),
                push_subscription_id = table.Column<Guid>(type: "uuid", nullable: false),
                status = table.Column<string>(type: "text", nullable: false),
                attempts = table.Column<int>(type: "integer", nullable: false),
                send_after = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                sent_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                last_error = table.Column<string>(type: "text", nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_notice", x => x.id);
                table.CheckConstraint("ck_notice_status", "status IN ('queued', 'sent', 'failed', 'cancelled')");
                table.ForeignKey(
                    name: "fk_notice_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_notice_customer_order_business_id_order_id",
                    columns: x => new { x.business_id, x.order_id },
                    principalTable: "customer_order",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_notice_push_subscription_business_id_push_subscription_id",
                    columns: x => new { x.business_id, x.push_subscription_id },
                    principalTable: "push_subscription",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "order_event",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                order_id = table.Column<Guid>(type: "uuid", nullable: false),
                type = table.Column<string>(type: "text", nullable: false),
                summary = table.Column<string>(type: "text", nullable: false),
                staff_member_id = table.Column<Guid>(type: "uuid", nullable: true),
                device_id = table.Column<Guid>(type: "uuid", nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_order_event", x => x.id);
                table.ForeignKey(
                    name: "fk_order_event_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_order_event_customer_order_business_id_order_id",
                    columns: x => new { x.business_id, x.order_id },
                    principalTable: "customer_order",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_order_event_device_business_id_device_id",
                    columns: x => new { x.business_id, x.device_id },
                    principalTable: "device",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_order_event_staff_member_business_id_staff_member_id",
                    columns: x => new { x.business_id, x.staff_member_id },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "order_follower",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                order_id = table.Column<Guid>(type: "uuid", nullable: false),
                visitor_id = table.Column<Guid>(type: "uuid", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_order_follower", x => x.id);
                table.ForeignKey(
                    name: "fk_order_follower_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_order_follower_customer_order_business_id_order_id",
                    columns: x => new { x.business_id, x.order_id },
                    principalTable: "customer_order",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_order_follower_visitor_business_id_visitor_id",
                    columns: x => new { x.business_id, x.visitor_id },
                    principalTable: "visitor",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "order_item",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                order_id = table.Column<Guid>(type: "uuid", nullable: false),
                product_id = table.Column<Guid>(type: "uuid", nullable: false),
                category_id = table.Column<Guid>(type: "uuid", nullable: false),
                product_name = table.Column<string>(type: "text", nullable: false),
                photo_id = table.Column<Guid>(type: "uuid", nullable: true),
                unit_price = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                source = table.Column<string>(type: "text", nullable: false),
                added_later = table.Column<bool>(type: "boolean", nullable: false),
                changed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                previous_summary = table.Column<string>(type: "text", nullable: true),
                request_state = table.Column<string>(type: "text", nullable: false),
                reject_reason = table.Column<string>(type: "text", nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                done_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                done_changed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                cancelled_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                cancel_reason = table.Column<string>(type: "text", nullable: true),
                cancel_seen_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_order_item", x => x.id);
                table.UniqueConstraint("ak_order_item_business_id_id", x => new { x.business_id, x.id });
                table.CheckConstraint("ck_order_item_request_state", "request_state IN ('none', 'pending', 'accepted', 'rejected')");
                table.CheckConstraint("ck_order_item_source", "source IN ('counter', 'customer')");
                table.CheckConstraint("ck_order_item_unit_price_positive", "unit_price >= 0");
                table.ForeignKey(
                    name: "fk_order_item_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_order_item_category_business_id_category_id",
                    columns: x => new { x.business_id, x.category_id },
                    principalTable: "category",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_order_item_customer_order_business_id_order_id",
                    columns: x => new { x.business_id, x.order_id },
                    principalTable: "customer_order",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_order_item_photo_business_id_photo_id",
                    columns: x => new { x.business_id, x.photo_id },
                    principalTable: "photo",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_order_item_product_business_id_product_id",
                    columns: x => new { x.business_id, x.product_id },
                    principalTable: "product",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "payment",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                order_id = table.Column<Guid>(type: "uuid", nullable: false),
                sales_day_id = table.Column<Guid>(type: "uuid", nullable: false),
                kind = table.Column<string>(type: "text", nullable: false),
                method = table.Column<string>(type: "text", nullable: false),
                amount = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                tendered = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: true),
                change_given = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: true),
                verified_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                staff_member_id = table.Column<Guid>(type: "uuid", nullable: false),
                device_id = table.Column<Guid>(type: "uuid", nullable: false),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_payment", x => x.id);
                table.CheckConstraint("ck_payment_amount_positive", "amount > 0");
                table.CheckConstraint("ck_payment_kind", "kind IN ('payment', 'refund')");
                table.CheckConstraint("ck_payment_method", "method IN ('cash', 'card', 'transfer')");
                table.ForeignKey(
                    name: "fk_payment_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_payment_customer_order_business_id_order_id",
                    columns: x => new { x.business_id, x.order_id },
                    principalTable: "customer_order",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_payment_device_business_id_device_id",
                    columns: x => new { x.business_id, x.device_id },
                    principalTable: "device",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_payment_sales_day_business_id_sales_day_id",
                    columns: x => new { x.business_id, x.sales_day_id },
                    principalTable: "sales_day",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_payment_staff_member_business_id_staff_member_id",
                    columns: x => new { x.business_id, x.staff_member_id },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "purchase_line",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                purchase_id = table.Column<Guid>(type: "uuid", nullable: false),
                supply_id = table.Column<Guid>(type: "uuid", nullable: false),
                quantity = table.Column<decimal>(type: "numeric(12,3)", precision: 12, scale: 3, nullable: false),
                price = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_purchase_line", x => x.id);
                table.CheckConstraint("ck_purchase_line_quantity_positive", "quantity > 0");
                table.ForeignKey(
                    name: "fk_purchase_line_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_purchase_line_purchase_business_id_purchase_id",
                    columns: x => new { x.business_id, x.purchase_id },
                    principalTable: "purchase",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_purchase_line_supply_business_id_supply_id",
                    columns: x => new { x.business_id, x.supply_id },
                    principalTable: "supply",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "order_item_option",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                order_item_id = table.Column<Guid>(type: "uuid", nullable: false),
                option_item_id = table.Column<Guid>(type: "uuid", nullable: false),
                name = table.Column<string>(type: "text", nullable: false),
                kind = table.Column<string>(type: "text", nullable: false),
                price_delta = table.Column<decimal>(type: "numeric(10,2)", precision: 10, scale: 2, nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_order_item_option", x => x.id);
                table.CheckConstraint("ck_order_item_option_kind", "kind IN ('choice', 'extra', 'remove')");
                table.ForeignKey(
                    name: "fk_order_item_option_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_order_item_option_option_item_business_id_option_item_id",
                    columns: x => new { x.business_id, x.option_item_id },
                    principalTable: "option_item",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_order_item_option_order_item_business_id_order_item_id",
                    columns: x => new { x.business_id, x.order_item_id },
                    principalTable: "order_item",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateTable(
            name: "stock_movement",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                supply_id = table.Column<Guid>(type: "uuid", nullable: false),
                kind = table.Column<string>(type: "text", nullable: false),
                quantity = table.Column<decimal>(type: "numeric(12,3)", precision: 12, scale: 3, nullable: false),
                order_item_id = table.Column<Guid>(type: "uuid", nullable: true),
                purchase_id = table.Column<Guid>(type: "uuid", nullable: true),
                staff_member_id = table.Column<Guid>(type: "uuid", nullable: true),
                created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_stock_movement", x => x.id);
                table.CheckConstraint("ck_stock_movement_kind", "kind IN ('purchase', 'use', 'undo_use', 'waste', 'count')");
                table.ForeignKey(
                    name: "fk_stock_movement_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_stock_movement_order_item_business_id_order_item_id",
                    columns: x => new { x.business_id, x.order_item_id },
                    principalTable: "order_item",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_stock_movement_purchase_business_id_purchase_id",
                    columns: x => new { x.business_id, x.purchase_id },
                    principalTable: "purchase",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_stock_movement_staff_member_business_id_staff_member_id",
                    columns: x => new { x.business_id, x.staff_member_id },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_stock_movement_supply_business_id_supply_id",
                    columns: x => new { x.business_id, x.supply_id },
                    principalTable: "supply",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name: "ix_app_user_username",
            table: "app_user",
            column: "username",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_attendance_business_id_corrected_by",
            table: "attendance",
            columns: new[] { "business_id", "corrected_by" });

        migrationBuilder.CreateIndex(
            name: "ix_attendance_business_id_staff_member_id_check_in_at",
            table: "attendance",
            columns: new[] { "business_id", "staff_member_id", "check_in_at" });

        migrationBuilder.CreateIndex(
            name: "ix_attendance_only_one_open",
            table: "attendance",
            columns: new[] { "business_id", "staff_member_id" },
            unique: true,
            filter: "check_out_at IS NULL");

        migrationBuilder.CreateIndex(
            name: "ix_business_slug",
            table: "business",
            column: "slug",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_business_hours_business_id",
            table: "business_hours",
            column: "business_id");

        migrationBuilder.CreateIndex(
            name: "ix_cash_count_business_id_sales_day_id_kind_attempt_denominati",
            table: "cash_count",
            columns: new[] { "business_id", "sales_day_id", "kind", "attempt", "denomination" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_cash_movement_business_id_sales_day_id",
            table: "cash_movement",
            columns: new[] { "business_id", "sales_day_id" });

        migrationBuilder.CreateIndex(
            name: "ix_cash_movement_business_id_staff_member_id",
            table: "cash_movement",
            columns: new[] { "business_id", "staff_member_id" });

        migrationBuilder.CreateIndex(
            name: "ix_connectivity_event_business_id_device_id",
            table: "connectivity_event",
            columns: new[] { "business_id", "device_id" });

        migrationBuilder.CreateIndex(
            name: "ix_customer_order_business_id_created_by",
            table: "customer_order",
            columns: new[] { "business_id", "created_by" });

        migrationBuilder.CreateIndex(
            name: "ix_customer_order_business_id_public_token",
            table: "customer_order",
            columns: new[] { "business_id", "public_token" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_customer_order_business_id_revision",
            table: "customer_order",
            columns: new[] { "business_id", "revision" });

        migrationBuilder.CreateIndex(
            name: "ix_customer_order_business_id_sales_day_id_folio",
            table: "customer_order",
            columns: new[] { "business_id", "sales_day_id", "folio" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_customer_order_business_id_status_created_at",
            table: "customer_order",
            columns: new[] { "business_id", "status", "created_at" });

        migrationBuilder.CreateIndex(
            name: "ix_device_token_hash",
            table: "device",
            column: "token_hash",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_notice_business_id_order_id",
            table: "notice",
            columns: new[] { "business_id", "order_id" });

        migrationBuilder.CreateIndex(
            name: "ix_notice_business_id_push_subscription_id",
            table: "notice",
            columns: new[] { "business_id", "push_subscription_id" });

        migrationBuilder.CreateIndex(
            name: "ix_notice_status_send_after",
            table: "notice",
            columns: new[] { "status", "send_after" });

        migrationBuilder.CreateIndex(
            name: "ix_option_item_business_id_option_group_id",
            table: "option_item",
            columns: new[] { "business_id", "option_group_id" });

        migrationBuilder.CreateIndex(
            name: "ix_order_event_business_id_device_id",
            table: "order_event",
            columns: new[] { "business_id", "device_id" });

        migrationBuilder.CreateIndex(
            name: "ix_order_event_business_id_order_id",
            table: "order_event",
            columns: new[] { "business_id", "order_id" });

        migrationBuilder.CreateIndex(
            name: "ix_order_event_business_id_staff_member_id",
            table: "order_event",
            columns: new[] { "business_id", "staff_member_id" });

        migrationBuilder.CreateIndex(
            name: "ix_order_follower_business_id_order_id_visitor_id",
            table: "order_follower",
            columns: new[] { "business_id", "order_id", "visitor_id" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_order_follower_business_id_visitor_id",
            table: "order_follower",
            columns: new[] { "business_id", "visitor_id" });

        migrationBuilder.CreateIndex(
            name: "ix_order_item_business_id_category_id",
            table: "order_item",
            columns: new[] { "business_id", "category_id" });

        migrationBuilder.CreateIndex(
            name: "ix_order_item_business_id_order_id",
            table: "order_item",
            columns: new[] { "business_id", "order_id" });

        migrationBuilder.CreateIndex(
            name: "ix_order_item_business_id_photo_id",
            table: "order_item",
            columns: new[] { "business_id", "photo_id" });

        migrationBuilder.CreateIndex(
            name: "ix_order_item_business_id_product_id",
            table: "order_item",
            columns: new[] { "business_id", "product_id" });

        migrationBuilder.CreateIndex(
            name: "ix_order_item_option_business_id_option_item_id",
            table: "order_item_option",
            columns: new[] { "business_id", "option_item_id" });

        migrationBuilder.CreateIndex(
            name: "ix_order_item_option_business_id_order_item_id",
            table: "order_item_option",
            columns: new[] { "business_id", "order_item_id" });

        migrationBuilder.CreateIndex(
            name: "ix_pairing_request_business_id_device_id",
            table: "pairing_request",
            columns: new[] { "business_id", "device_id" });

        migrationBuilder.CreateIndex(
            name: "ix_pairing_request_code_hash",
            table: "pairing_request",
            column: "code_hash");

        migrationBuilder.CreateIndex(
            name: "ix_password_reset_token_hash",
            table: "password_reset",
            column: "token_hash",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_password_reset_user_id",
            table: "password_reset",
            column: "user_id");

        migrationBuilder.CreateIndex(
            name: "ix_payment_business_id_device_id",
            table: "payment",
            columns: new[] { "business_id", "device_id" });

        migrationBuilder.CreateIndex(
            name: "ix_payment_business_id_order_id",
            table: "payment",
            columns: new[] { "business_id", "order_id" });

        migrationBuilder.CreateIndex(
            name: "ix_payment_business_id_sales_day_id",
            table: "payment",
            columns: new[] { "business_id", "sales_day_id" });

        migrationBuilder.CreateIndex(
            name: "ix_payment_business_id_staff_member_id",
            table: "payment",
            columns: new[] { "business_id", "staff_member_id" });

        migrationBuilder.CreateIndex(
            name: "ix_processed_command_business_id_command_id",
            table: "processed_command",
            columns: new[] { "business_id", "command_id" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_processed_command_business_id_device_id",
            table: "processed_command",
            columns: new[] { "business_id", "device_id" });

        migrationBuilder.CreateIndex(
            name: "ix_processed_command_business_id_staff_member_id",
            table: "processed_command",
            columns: new[] { "business_id", "staff_member_id" });

        migrationBuilder.CreateIndex(
            name: "ix_product_business_id_category_id",
            table: "product",
            columns: new[] { "business_id", "category_id" });

        migrationBuilder.CreateIndex(
            name: "ix_product_business_id_photo_id",
            table: "product",
            columns: new[] { "business_id", "photo_id" });

        migrationBuilder.CreateIndex(
            name: "ix_product_option_group_business_id_option_group_id",
            table: "product_option_group",
            columns: new[] { "business_id", "option_group_id" });

        migrationBuilder.CreateIndex(
            name: "ix_product_option_group_business_id_product_id_option_group_id",
            table: "product_option_group",
            columns: new[] { "business_id", "product_id", "option_group_id" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_purchase_business_id_cash_movement_id",
            table: "purchase",
            columns: new[] { "business_id", "cash_movement_id" });

        migrationBuilder.CreateIndex(
            name: "ix_purchase_business_id_supplier_id",
            table: "purchase",
            columns: new[] { "business_id", "supplier_id" });

        migrationBuilder.CreateIndex(
            name: "ix_purchase_line_business_id_purchase_id",
            table: "purchase_line",
            columns: new[] { "business_id", "purchase_id" });

        migrationBuilder.CreateIndex(
            name: "ix_purchase_line_business_id_supply_id",
            table: "purchase_line",
            columns: new[] { "business_id", "supply_id" });

        migrationBuilder.CreateIndex(
            name: "ix_push_subscription_business_id_endpoint",
            table: "push_subscription",
            columns: new[] { "business_id", "endpoint" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_push_subscription_business_id_visitor_id",
            table: "push_subscription",
            columns: new[] { "business_id", "visitor_id" });

        migrationBuilder.CreateIndex(
            name: "ix_recipe_line_business_id_option_item_id",
            table: "recipe_line",
            columns: new[] { "business_id", "option_item_id" });

        migrationBuilder.CreateIndex(
            name: "ix_recipe_line_business_id_product_id",
            table: "recipe_line",
            columns: new[] { "business_id", "product_id" });

        migrationBuilder.CreateIndex(
            name: "ix_recipe_line_business_id_supply_id",
            table: "recipe_line",
            columns: new[] { "business_id", "supply_id" });

        migrationBuilder.CreateIndex(
            name: "ix_sales_day_business_id_closed_by",
            table: "sales_day",
            columns: new[] { "business_id", "closed_by" });

        migrationBuilder.CreateIndex(
            name: "ix_sales_day_business_id_label_date_sequence",
            table: "sales_day",
            columns: new[] { "business_id", "label_date", "sequence" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_sales_day_business_id_opened_by",
            table: "sales_day",
            columns: new[] { "business_id", "opened_by" });

        migrationBuilder.CreateIndex(
            name: "ix_sales_day_only_one_open",
            table: "sales_day",
            column: "business_id",
            unique: true,
            filter: "closed_at IS NULL");

        migrationBuilder.CreateIndex(
            name: "ix_shopping_item_business_id_supplier_id",
            table: "shopping_item",
            columns: new[] { "business_id", "supplier_id" });

        migrationBuilder.CreateIndex(
            name: "ix_shopping_item_business_id_supply_id",
            table: "shopping_item",
            columns: new[] { "business_id", "supply_id" });

        migrationBuilder.CreateIndex(
            name: "ix_special_day_business_id_date",
            table: "special_day",
            columns: new[] { "business_id", "date" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_staff_member_business_id_user_id",
            table: "staff_member",
            columns: new[] { "business_id", "user_id" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_staff_member_user_id",
            table: "staff_member",
            column: "user_id");

        migrationBuilder.CreateIndex(
            name: "ix_staff_shift_business_id_staff_member_id",
            table: "staff_shift",
            columns: new[] { "business_id", "staff_member_id" });

        migrationBuilder.CreateIndex(
            name: "ix_stock_alert_business_id_resolved_by",
            table: "stock_alert",
            columns: new[] { "business_id", "resolved_by" });

        migrationBuilder.CreateIndex(
            name: "ix_stock_alert_business_id_supply_id",
            table: "stock_alert",
            columns: new[] { "business_id", "supply_id" });

        migrationBuilder.CreateIndex(
            name: "ix_stock_movement_business_id_order_item_id",
            table: "stock_movement",
            columns: new[] { "business_id", "order_item_id" });

        migrationBuilder.CreateIndex(
            name: "ix_stock_movement_business_id_purchase_id",
            table: "stock_movement",
            columns: new[] { "business_id", "purchase_id" });

        migrationBuilder.CreateIndex(
            name: "ix_stock_movement_business_id_staff_member_id",
            table: "stock_movement",
            columns: new[] { "business_id", "staff_member_id" });

        migrationBuilder.CreateIndex(
            name: "ix_stock_movement_business_id_supply_id",
            table: "stock_movement",
            columns: new[] { "business_id", "supply_id" });

        migrationBuilder.CreateIndex(
            name: "ix_supplier_supply_business_id_supplier_id_supply_id",
            table: "supplier_supply",
            columns: new[] { "business_id", "supplier_id", "supply_id" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_supplier_supply_business_id_supply_id",
            table: "supplier_supply",
            columns: new[] { "business_id", "supply_id" });

        migrationBuilder.CreateIndex(
            name: "ix_user_session_business_id_staff_member_id",
            table: "user_session",
            columns: new[] { "business_id", "staff_member_id" });

        migrationBuilder.CreateIndex(
            name: "ix_user_session_token_hash",
            table: "user_session",
            column: "token_hash",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_user_session_user_id",
            table: "user_session",
            column: "user_id");

        migrationBuilder.CreateIndex(
            name: "ix_visitor_business_id_token_hash",
            table: "visitor",
            columns: new[] { "business_id", "token_hash" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_visitor_link_business_id_code_hash",
            table: "visitor_link",
            columns: new[] { "business_id", "code_hash" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_visitor_link_business_id_visitor_id",
            table: "visitor_link",
            columns: new[] { "business_id", "visitor_id" });

        RowSecurity.Prepare(migrationBuilder);
        RowSecurity.AllowRuntime(migrationBuilder, "app_user");
        RowSecurity.AllowRuntime(migrationBuilder, "password_reset");
        RowSecurity.Protect(migrationBuilder, "business", "id = (SELECT current_business_id())");

        // Un código recién creado todavía no tiene negocio; se le asigna al aprobarlo.
        RowSecurity.Protect(
            migrationBuilder,
            "pairing_request",
            "business_id IS NULL OR business_id = (SELECT current_business_id())");
        RowSecurity.ProtectBusinessTables(
            migrationBuilder,
            "attendance",
            "business_hours",
            "cash_count",
            "cash_movement",
            "category",
            "connectivity_event",
            "customer_order",
            "device",
            "notice",
            "option_group",
            "option_item",
            "order_event",
            "order_follower",
            "order_item",
            "order_item_option",
            "payment",
            "photo",
            "processed_command",
            "product",
            "product_option_group",
            "purchase",
            "purchase_line",
            "push_subscription",
            "recipe_line",
            "sales_day",
            "shopping_item",
            "special_day",
            "staff_member",
            "staff_shift",
            "stock_alert",
            "stock_movement",
            "supplier",
            "supplier_supply",
            "supply",
            "user_session",
            "visitor",
            "visitor_link");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "attendance");

        migrationBuilder.DropTable(
            name: "business_hours");

        migrationBuilder.DropTable(
            name: "cash_count");

        migrationBuilder.DropTable(
            name: "connectivity_event");

        migrationBuilder.DropTable(
            name: "notice");

        migrationBuilder.DropTable(
            name: "order_event");

        migrationBuilder.DropTable(
            name: "order_follower");

        migrationBuilder.DropTable(
            name: "order_item_option");

        migrationBuilder.DropTable(
            name: "pairing_request");

        migrationBuilder.DropTable(
            name: "password_reset");

        migrationBuilder.DropTable(
            name: "payment");

        migrationBuilder.DropTable(
            name: "processed_command");

        migrationBuilder.DropTable(
            name: "product_option_group");

        migrationBuilder.DropTable(
            name: "purchase_line");

        migrationBuilder.DropTable(
            name: "recipe_line");

        migrationBuilder.DropTable(
            name: "shopping_item");

        migrationBuilder.DropTable(
            name: "special_day");

        migrationBuilder.DropTable(
            name: "staff_shift");

        migrationBuilder.DropTable(
            name: "stock_alert");

        migrationBuilder.DropTable(
            name: "stock_movement");

        migrationBuilder.DropTable(
            name: "supplier_supply");

        migrationBuilder.DropTable(
            name: "user_session");

        migrationBuilder.DropTable(
            name: "visitor_link");

        migrationBuilder.DropTable(
            name: "push_subscription");

        migrationBuilder.DropTable(
            name: "device");

        migrationBuilder.DropTable(
            name: "option_item");

        migrationBuilder.DropTable(
            name: "order_item");

        migrationBuilder.DropTable(
            name: "purchase");

        migrationBuilder.DropTable(
            name: "supply");

        migrationBuilder.DropTable(
            name: "visitor");

        migrationBuilder.DropTable(
            name: "option_group");

        migrationBuilder.DropTable(
            name: "customer_order");

        migrationBuilder.DropTable(
            name: "product");

        migrationBuilder.DropTable(
            name: "cash_movement");

        migrationBuilder.DropTable(
            name: "supplier");

        migrationBuilder.DropTable(
            name: "category");

        migrationBuilder.DropTable(
            name: "photo");

        migrationBuilder.DropTable(
            name: "sales_day");

        migrationBuilder.DropTable(
            name: "staff_member");

        migrationBuilder.DropTable(
            name: "app_user");

        migrationBuilder.DropTable(
            name: "business");

        // El rol se queda: es del servidor y puede tener conexiones abiertas.
        migrationBuilder.Sql("DROP FUNCTION current_business_id();");
    }
}
