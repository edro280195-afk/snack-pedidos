using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Schedules;

namespace SnackPedidos.Infrastructure.Persistence.Model;

internal static class SchedulesModel
{
    public static void Configure(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<BusinessHours>(hours =>
        {
            hours.Property(entity => entity.Weekday).HasConversion<short>();
            hours.HasIndex(entity => new { entity.BusinessId, entity.Weekday, entity.OpensAt }).IsUnique();
            hours.ToTable(table => table.HasCheckConstraint("ck_business_hours_weekday", "weekday BETWEEN 0 AND 6"));
        });

        modelBuilder.Entity<SpecialDay>(day =>
        {
            day.HasIndex(entity => new { entity.BusinessId, entity.Date }).IsUnique();
            day.ToTable(table => table.HasCheckConstraint(
                "ck_special_day_hours", "closed = (opens_at IS NULL) AND closed = (closes_at IS NULL)"));
        });

        modelBuilder.Entity<StaffShift>(shift =>
        {
            shift.BelongsTo<StaffMember>(nameof(StaffShift.StaffMemberId));
            shift.HasIndex(entity => new { entity.BusinessId, entity.StartsAt });
            shift.ToTable(table => table.HasCheckConstraint("ck_staff_shift_order", "ends_at > starts_at"));
        });

        modelBuilder.Entity<Attendance>(attendance =>
        {
            attendance.BelongsTo<StaffMember>(nameof(Attendance.StaffMemberId));
            attendance.HasIndex(entity => new { entity.BusinessId, entity.StaffMemberId, entity.CheckInAt });
            attendance.HasIndex(entity => new { entity.BusinessId, entity.CheckInAt });

            // Una persona no puede tener dos entradas sin salida. Las olvidadas y las quitadas ya no cuentan.
            attendance.HasIndex(entity => new { entity.BusinessId, entity.StaffMemberId }, "ix_attendance_only_one_open")
                .HasDatabaseName("ix_attendance_only_one_open")
                .IsUnique()
                .HasFilter("check_out_at IS NULL AND NOT missing_check_out AND removed_at IS NULL");
            attendance.ToTable(table =>
            {
                table.HasCheckConstraint("ck_attendance_order", "check_out_at IS NULL OR check_out_at >= check_in_at");
                table.HasCheckConstraint("ck_attendance_check_out", "(check_out_at IS NULL) = (check_out_confirmed IS NULL)");
                table.HasCheckConstraint("ck_attendance_missing", "NOT missing_check_out OR check_out_at IS NULL");
            });
        });

        modelBuilder.Entity<AttendanceCorrection>(correction =>
        {
            correction.BelongsTo<Attendance>(nameof(AttendanceCorrection.AttendanceId));
            correction.BelongsTo<StaffMember>(nameof(AttendanceCorrection.CorrectedBy));
            correction.HasIndex(entity => new { entity.BusinessId, entity.AttendanceId, entity.CorrectedAt });
        });
    }
}
