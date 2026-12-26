using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Catalog;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Infrastructure.Platform;

/// <param name="Menu">Menú con el que empieza. Nulo para empezar en blanco.</param>
public sealed record NewBusiness(
    string Name, string Slug, string Timezone, string OwnerUsername, string OwnerName, MenuTemplate? Menu = null);

/// <summary>La contraseña temporal es nula cuando el dueño ya tenía usuario en la plataforma.</summary>
public sealed record CreatedBusiness(Guid BusinessId, string? TemporaryPassword);

public sealed record BusinessStatus(
    string Name,
    string Slug,
    string Timezone,
    PlanStatus Plan,
    DateTimeOffset? TrialEndsAt,
    DateTimeOffset? PaidUntil,
    IReadOnlyList<string> OwnerUsernames,
    int People,
    int Devices);

public sealed class PlatformException(string message) : Exception(message);

/// <summary>Altas de la plataforma. Cada negocio nace con sus propias llaves de avisos.</summary>
public sealed class BusinessService(
    BusinessDatabase database, SecretHasher hasher, SecretBox secrets, PasswordService passwords, TimeProvider clock)
{
    public async Task<CreatedBusiness> CreateAsync(NewBusiness request, CancellationToken cancellationToken)
    {
        var username = UsernameRules.Normalize(request.OwnerUsername);
        Check(SlugRules.FindProblem(request.Slug));
        Check(UsernameRules.FindProblem(username));
        Check(NameRules.FindProblem(request.Name, 60));
        Check(NameRules.FindProblem(request.OwnerName, 40));
        Check(TimeZoneInfo.TryFindSystemTimeZoneById(request.Timezone, out var zone) && zone.HasIanaId
            ? null
            : "La zona horaria no existe. Ejemplo: America/Matamoros");

        var businessId = Guid.CreateVersion7();
        var vapid = VapidKeys.Create();
        var now = clock.GetUtcNow();
        await using var db = database.Open(businessId);
        try
        {
            return await db.InTransactionAsync(
                async token =>
                {
                    if (await db.Set<Business>().IgnoreQueryFilters().AnyAsync(business => business.Slug == request.Slug, token))
                    {
                        throw SlugTaken(request.Slug);
                    }

                    var owner = await db.Set<AppUser>().SingleOrDefaultAsync(user => user.Username == username, token);
                    string? temporary = null;
                    if (owner is null)
                    {
                        temporary = TemporaryPassword.Create();
                        owner = NewUser(username, temporary, now);
                        db.Add(owner);
                    }

                    db.Add(new Business
                    {
                        Id = businessId,
                        Name = request.Name.Trim(),
                        Slug = request.Slug,
                        Timezone = request.Timezone,
                        VapidPublicKey = vapid.PublicKey,
                        VapidPrivateKeyEncrypted = secrets.Seal(businessId, vapid.PrivateKey),
                        CreatedAt = now,
                    });
                    db.Add(new StaffMember
                    {
                        UserId = owner.Id,
                        Name = request.OwnerName.Trim(),
                        Color = StaffColors.ForPosition(0),
                        Role = StaffRole.Owner,
                        CreatedAt = now,
                    });
                    request.Menu?.AddTo(db);
                    await db.SaveChangesAsync(token);
                    return new CreatedBusiness(businessId, temporary);
                },
                cancellationToken);
        }
        catch (DbUpdateException exception) when (exception.InnerException is Npgsql.PostgresException { ConstraintName: "ix_business_slug" })
        {
            throw SlugTaken(request.Slug);
        }
    }

    public async Task<string> CreatePlatformAdminAsync(string requestedUsername, CancellationToken cancellationToken)
    {
        var username = UsernameRules.Normalize(requestedUsername);
        Check(UsernameRules.FindProblem(username));
        var temporary = TemporaryPassword.Create();
        await using var db = database.Open(null);
        return await db.InTransactionAsync(
            async token =>
            {
                if (await db.Set<AppUser>().AnyAsync(user => user.Username == username, token))
                {
                    throw new PlatformException($"El usuario {username} ya existe.");
                }

                var admin = NewUser(username, temporary, clock.GetUtcNow());
                admin.IsPlatformAdmin = true;
                db.Add(admin);
                await db.SaveChangesAsync(token);
                return temporary;
            },
            cancellationToken);
    }

    public async Task<BusinessStatus> GetStatusAsync(string slug, CancellationToken cancellationToken)
    {
        var business = await FindAsync(slug, cancellationToken);
        await using var db = database.Open(business.Id);
        return await db.InTransactionAsync(
            async token => new BusinessStatus(
                business.Name,
                business.Slug,
                business.Timezone,
                business.PlanStatus,
                business.TrialEndsAt,
                business.PaidUntil,
                await Owners(db).Select(user => user.Username).ToListAsync(token),
                await db.Set<StaffMember>().CountAsync(staff => staff.Active, token),
                await db.Set<Device>().CountAsync(device => device.RevokedAt == null, token)),
            cancellationToken);
    }

    /// <summary>El plan cubre el día completo indicado, en la hora del negocio.</summary>
    public async Task RegisterPaymentAsync(string slug, DateOnly until, CancellationToken cancellationToken)
    {
        var business = await FindAsync(slug, cancellationToken);
        var zone = TimeZoneInfo.FindSystemTimeZoneById(business.Timezone);
        var end = until.AddDays(1).ToDateTime(TimeOnly.MinValue);
        DateTimeOffset? paidUntil = new DateTimeOffset(end, zone.GetUtcOffset(end)).ToUniversalTime();
        Check(paidUntil > clock.GetUtcNow() ? null : "La fecha de pago ya pasó.");

        await using var db = database.Open(business.Id);
        await db.InTransactionAsync(
            token => db.Set<Business>()
                .Where(entity => entity.Id == business.Id)
                .ExecuteUpdateAsync(
                    set => set
                        .SetProperty(entity => entity.PlanStatus, PlanStatus.Active)
                        .SetProperty(entity => entity.PaidUntil, paidUntil),
                    token),
            cancellationToken);
    }

    public async Task<string> CreateOwnerResetAsync(string slug, string ownerUsername, CancellationToken cancellationToken)
    {
        var username = UsernameRules.Normalize(ownerUsername);
        var business = await FindAsync(slug, cancellationToken);
        await using var db = database.Open(business.Id);
        var owner = await db.InTransactionAsync(
            token => Owners(db).AsNoTracking().SingleOrDefaultAsync(user => user.Username == username, token), cancellationToken);
        return owner is null
            ? throw new PlatformException($"{username} no es dueño de {slug}.")
            : await passwords.CreateResetAsync(owner.Id, cancellationToken);
    }

    private static IQueryable<AppUser> Owners(AppDbContext db) =>
        db.Set<StaffMember>()
            .Where(staff => staff.Role == StaffRole.Owner && staff.Active)
            .OrderBy(staff => staff.CreatedAt)
            .Join(db.Set<AppUser>(), staff => staff.UserId, user => user.Id, (_, user) => user);

    private async Task<Business> FindAsync(string slug, CancellationToken cancellationToken)
    {
        await using var db = database.Open(null);
        return await db.InTransactionAsync(
            token => db.Set<Business>().IgnoreQueryFilters().AsNoTracking().SingleOrDefaultAsync(business => business.Slug == slug, token),
            cancellationToken) ?? throw new PlatformException($"No hay un negocio con el enlace {slug}.");
    }

    private AppUser NewUser(string username, string temporaryPassword, DateTimeOffset now) => new()
    {
        Username = username,
        PasswordHash = hasher.HashPassword(temporaryPassword),
        MustChangePassword = true,
        PasswordChangedAt = now,
        CreatedAt = now,
    };

    private static PlatformException SlugTaken(string slug) => new($"El enlace {slug} ya está ocupado.");

    private static void Check(string? problem)
    {
        if (problem is not null)
        {
            throw new PlatformException(problem);
        }
    }
}
