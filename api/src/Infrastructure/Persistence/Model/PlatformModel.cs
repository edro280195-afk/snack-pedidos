using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Catalog;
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

            // La base rechaza el logo de otro negocio.
            business.HasOne<Photo>().WithMany()
                .HasForeignKey(entity => new { entity.Id, entity.LogoId })
                .HasPrincipalKey(photo => new { photo.BusinessId, photo.Id })
                .OnDelete(DeleteBehavior.Restrict);
            business.ToTable(table =>
            {
                table.HasCheckConstraint("ck_business_slug_format", "slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'");
                table.HasCheckConstraint("ck_business_late_minutes_positive", "late_minutes > 0");
                table.HasCheckConstraint("ck_business_practice", "plan_status <> 'practice' OR practice_ended_at IS NULL");
            });
        });

        modelBuilder.Entity<StaffMember>(staff =>
        {
            staff.HasOne<AppUser>().WithMany().HasForeignKey(entity => entity.UserId).OnDelete(DeleteBehavior.Restrict);
            staff.HasIndex(entity => new { entity.BusinessId, entity.UserId }).IsUnique();
        });

        modelBuilder.Entity<StaffChange>(change =>
        {
            change.BelongsTo<StaffMember>(nameof(StaffChange.StaffMemberId));
            change.BelongsTo<StaffMember>(nameof(StaffChange.ChangedById));
            change.HasIndex(entity => new { entity.BusinessId, entity.StaffMemberId, entity.CreatedAt });
        });

        modelBuilder.Entity<Storefront>(front =>
        {
            // Una por negocio.
            front.HasIndex(entity => entity.BusinessId).IsUnique();
            front.BelongsTo<Photo>(nameof(Storefront.CoverId));
            front.Property(entity => entity.Latitude).HasPrecision(9, 6);
            front.Property(entity => entity.Longitude).HasPrecision(9, 6);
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

        modelBuilder.Entity<PlatformSession>(session =>
        {
            session.HasOne<AppUser>().WithMany().HasForeignKey(entity => entity.UserId).OnDelete(DeleteBehavior.Restrict);
            session.HasIndex(entity => entity.TokenHash).IsUnique();
        });

        modelBuilder.Entity<PlatformAction>().HasIndex(entity => new { entity.BusinessId, entity.CreatedAt });

        modelBuilder.Entity<Device>(device =>
        {
            device.HasIndex(entity => entity.TokenHash).IsUnique();
            // Dos mostradores con la misma letra darían dos pedidos "B12".
            device.HasIndex(entity => new { entity.BusinessId, entity.Letter }).IsUnique().HasFilter("revoked_at IS NULL");
            device.ToTable(table =>
            {
                table.HasCheckConstraint("ck_device_letter_counter", "(role = 'counter') = (letter IS NOT NULL)");
                table.HasCheckConstraint("ck_device_alert_token_counter", "alert_token IS NULL OR (role = 'counter' AND revoked_at IS NULL)");
            });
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
