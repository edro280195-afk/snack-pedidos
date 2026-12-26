using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Platform;

namespace SnackPedidos.Infrastructure.Persistence.Model;

internal static class PlatformModel
{
    public static void Configure(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<AppUser>(user =>
        {
            user.HasIndex(entity => entity.Username).IsUnique();
            user.ToTable(table => table.HasCheckConstraint("ck_app_user_username_lower", "username = lower(username)"));
        });

        modelBuilder.Entity<Business>(business =>
        {
            business.HasIndex(entity => entity.Slug).IsUnique();
            business.ToTable(table =>
            {
                table.HasCheckConstraint("ck_business_slug_format", "slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'");
                table.HasCheckConstraint("ck_business_late_minutes_positive", "late_minutes > 0");
            });
        });

        modelBuilder.Entity<StaffMember>(staff =>
        {
            staff.HasOne<AppUser>().WithMany().HasForeignKey(entity => entity.UserId).OnDelete(DeleteBehavior.Restrict);
            staff.HasIndex(entity => new { entity.BusinessId, entity.UserId }).IsUnique();
        });

        modelBuilder.Entity<UserSession>(session =>
        {
            session.HasOne<AppUser>().WithMany().HasForeignKey(entity => entity.UserId).OnDelete(DeleteBehavior.Restrict);
            session.BelongsTo<StaffMember>(nameof(UserSession.StaffMemberId));
            session.BelongsTo<Device>(nameof(UserSession.DeviceId));
            session.HasIndex(entity => entity.TokenHash).IsUnique();
        });

        modelBuilder.Entity<PasswordReset>(reset =>
        {
            reset.HasOne<AppUser>().WithMany().HasForeignKey(entity => entity.UserId).OnDelete(DeleteBehavior.Restrict);
            reset.HasIndex(entity => entity.TokenHash).IsUnique();
        });

        modelBuilder.Entity<Device>(device =>
        {
            device.HasIndex(entity => entity.TokenHash).IsUnique();

            // El mostrador asigna los números: dos a la vez los repetirían al vender sin internet.
            device.HasIndex(entity => entity.BusinessId, "ix_device_only_one_counter")
                .HasDatabaseName("ix_device_only_one_counter")
                .IsUnique()
                .HasFilter("role = 'counter' AND revoked_at IS NULL");
        });

        modelBuilder.Entity<PairingRequest>(pairing =>
        {
            pairing.HasOne<Business>().WithMany().HasForeignKey(entity => entity.BusinessId).OnDelete(DeleteBehavior.Restrict);
            pairing.BelongsTo<Device>(nameof(PairingRequest.DeviceId));
            // Dos teles no pueden mostrar el mismo código al mismo tiempo.
            pairing.HasIndex(entity => entity.CodeHash).IsUnique().HasFilter("approved_at IS NULL");
        });

        modelBuilder.Entity<PinAttempt>(attempt =>
        {
            attempt.BelongsTo<Device>(nameof(PinAttempt.DeviceId));
            attempt.BelongsTo<StaffMember>(nameof(PinAttempt.StaffMemberId));
            attempt.HasIndex(entity => new { entity.BusinessId, entity.DeviceId, entity.StaffMemberId }).IsUnique();
        });
    }
}
