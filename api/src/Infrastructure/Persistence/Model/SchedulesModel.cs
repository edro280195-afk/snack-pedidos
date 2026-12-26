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
            hours.ToTable(table => table.HasCheckConstraint("ck_business_hours_weekday", "weekday BETWEEN 0 AND 6"));
        });

        modelBuilder.Entity<SpecialDay>().HasIndex(entity => new { entity.BusinessId, entity.Date }).IsUnique();

        modelBuilder.Entity<StaffShift>(shift =>
        {
            shift.BelongsTo<StaffMember>(nameof(StaffShift.StaffMemberId));
            shift.ToTable(table => table.HasCheckConstraint("ck_staff_shift_order", "ends_at > starts_at"));
        });

        modelBuilder.Entity<Attendance>(attendance =>
        {
            attendance.BelongsTo<StaffMember>(nameof(Attendance.StaffMemberId));
            attendance.BelongsTo<StaffMember>(nameof(Attendance.CorrectedBy));
            attendance.Property(entity => entity.PreviousValue).HasColumnType("jsonb");

            attendance.HasIndex(entity => new { entity.BusinessId, entity.StaffMemberId, entity.CheckInAt });

            // Una persona no puede tener dos entradas sin salida.
            attendance.HasIndex(entity => new { entity.BusinessId, entity.StaffMemberId }, "ix_attendance_only_one_open")
                .HasDatabaseName("ix_attendance_only_one_open")
                .IsUnique()
                .HasFilter("check_out_at IS NULL");
            attendance.ToTable(table =>
                table.HasCheckConstraint("ck_attendance_order", "check_out_at IS NULL OR check_out_at >= check_in_at"));
        });
    }
}
