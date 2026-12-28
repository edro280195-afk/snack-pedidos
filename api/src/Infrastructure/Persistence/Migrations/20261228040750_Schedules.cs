using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SnackPedidos.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class _20261228040750_Schedules : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "fk_attendance_staff_member_business_id_corrected_by",
            table: "attendance");

        migrationBuilder.DropIndex(
            name: "ix_business_hours_business_id",
            table: "business_hours");

        migrationBuilder.DropIndex(
            name: "ix_attendance_business_id_corrected_by",
            table: "attendance");

        migrationBuilder.DropIndex(
            name: "ix_attendance_only_one_open",
            table: "attendance");

        migrationBuilder.DropColumn(
            name: "corrected_by",
            table: "attendance");

        migrationBuilder.DropColumn(
            name: "previous_value",
            table: "attendance");

        migrationBuilder.AddColumn<bool>(
            name: "check_in_confirmed",
            table: "attendance",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<bool>(
            name: "check_out_confirmed",
            table: "attendance",
            type: "boolean",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "missing_check_out",
            table: "attendance",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "removed_at",
            table: "attendance",
            type: "timestamp with time zone",
            nullable: true);

        // Hasta hoy nadie podía registrar su hora sin haber entrado.
        migrationBuilder.Sql(
            "UPDATE attendance SET check_in_confirmed = true, check_out_confirmed = CASE WHEN check_out_at IS NOT NULL THEN true END;");

        migrationBuilder.AddUniqueConstraint(
            name: "ak_attendance_business_id_id",
            table: "attendance",
            columns: new[] { "business_id", "id" });

        migrationBuilder.CreateTable(
            name: "attendance_correction",
            columns: table => new
            {
                id = table.Column<Guid>(type: "uuid", nullable: false),
                attendance_id = table.Column<Guid>(type: "uuid", nullable: false),
                kind = table.Column<string>(type: "text", nullable: false),
                corrected_by = table.Column<Guid>(type: "uuid", nullable: false),
                corrected_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                previous_check_in_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                previous_check_out_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                business_id = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("pk_attendance_correction", x => x.id);
                table.CheckConstraint("ck_attendance_correction_kind", "kind IN ('added', 'changed', 'removed')");
                table.ForeignKey(
                    name: "fk_attendance_correction_attendance_business_id_attendance_id",
                    columns: x => new { x.business_id, x.attendance_id },
                    principalTable: "attendance",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_attendance_correction_business_business_id",
                    column: x => x.business_id,
                    principalTable: "business",
                    principalColumn: "id",
                    onDelete: ReferentialAction.Restrict);
                table.ForeignKey(
                    name: "fk_attendance_correction_staff_member_business_id_corrected_by",
                    columns: x => new { x.business_id, x.corrected_by },
                    principalTable: "staff_member",
                    principalColumns: new[] { "business_id", "id" },
                    onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex(
            name: "ix_staff_shift_business_id_starts_at",
            table: "staff_shift",
            columns: new[] { "business_id", "starts_at" });

        migrationBuilder.AddCheckConstraint(
            name: "ck_special_day_hours",
            table: "special_day",
            sql: "closed = (opens_at IS NULL) AND closed = (closes_at IS NULL)");

        migrationBuilder.CreateIndex(
            name: "ix_business_hours_business_id_weekday_opens_at",
            table: "business_hours",
            columns: new[] { "business_id", "weekday", "opens_at" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "ix_attendance_business_id_check_in_at",
            table: "attendance",
            columns: new[] { "business_id", "check_in_at" });

        migrationBuilder.CreateIndex(
            name: "ix_attendance_only_one_open",
            table: "attendance",
            columns: new[] { "business_id", "staff_member_id" },
            unique: true,
            filter: "check_out_at IS NULL AND NOT missing_check_out AND removed_at IS NULL");

        migrationBuilder.AddCheckConstraint(
            name: "ck_attendance_check_out",
            table: "attendance",
            sql: "(check_out_at IS NULL) = (check_out_confirmed IS NULL)");

        migrationBuilder.AddCheckConstraint(
            name: "ck_attendance_missing",
            table: "attendance",
            sql: "NOT missing_check_out OR check_out_at IS NULL");

        migrationBuilder.CreateIndex(
            name: "ix_attendance_correction_business_id_attendance_id_corrected_at",
            table: "attendance_correction",
            columns: new[] { "business_id", "attendance_id", "corrected_at" });

        migrationBuilder.CreateIndex(
            name: "ix_attendance_correction_business_id_corrected_by",
            table: "attendance_correction",
            columns: new[] { "business_id", "corrected_by" });

        RowSecurity.ProtectBusinessTables(migrationBuilder, "attendance_correction");
        AttendanceProtection.Add(migrationBuilder);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        AttendanceProtection.Remove(migrationBuilder);

        migrationBuilder.DropTable(
            name: "attendance_correction");

        migrationBuilder.DropIndex(
            name: "ix_staff_shift_business_id_starts_at",
            table: "staff_shift");

        migrationBuilder.DropCheckConstraint(
            name: "ck_special_day_hours",
            table: "special_day");

        migrationBuilder.DropIndex(
            name: "ix_business_hours_business_id_weekday_opens_at",
            table: "business_hours");

        migrationBuilder.DropUniqueConstraint(
            name: "ak_attendance_business_id_id",
            table: "attendance");

        migrationBuilder.DropIndex(
            name: "ix_attendance_business_id_check_in_at",
            table: "attendance");

        migrationBuilder.DropIndex(
            name: "ix_attendance_only_one_open",
            table: "attendance");

        migrationBuilder.DropCheckConstraint(
            name: "ck_attendance_check_out",
            table: "attendance");

        migrationBuilder.DropCheckConstraint(
            name: "ck_attendance_missing",
            table: "attendance");

        migrationBuilder.DropColumn(
            name: "check_in_confirmed",
            table: "attendance");

        migrationBuilder.DropColumn(
            name: "check_out_confirmed",
            table: "attendance");

        migrationBuilder.DropColumn(
            name: "missing_check_out",
            table: "attendance");

        migrationBuilder.DropColumn(
            name: "removed_at",
            table: "attendance");

        migrationBuilder.AddColumn<Guid>(
            name: "corrected_by",
            table: "attendance",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "previous_value",
            table: "attendance",
            type: "jsonb",
            nullable: true);

        migrationBuilder.CreateIndex(
            name: "ix_business_hours_business_id",
            table: "business_hours",
            column: "business_id");

        migrationBuilder.CreateIndex(
            name: "ix_attendance_business_id_corrected_by",
            table: "attendance",
            columns: new[] { "business_id", "corrected_by" });

        migrationBuilder.CreateIndex(
            name: "ix_attendance_only_one_open",
            table: "attendance",
            columns: new[] { "business_id", "staff_member_id" },
            unique: true,
            filter: "check_out_at IS NULL");

        migrationBuilder.AddForeignKey(
            name: "fk_attendance_staff_member_business_id_corrected_by",
            table: "attendance",
            columns: new[] { "business_id", "corrected_by" },
            principalTable: "staff_member",
            principalColumns: new[] { "business_id", "id" },
            onDelete: ReferentialAction.Restrict);
    }
}
