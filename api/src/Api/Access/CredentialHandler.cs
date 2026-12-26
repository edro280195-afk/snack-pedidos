using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Access;

/// <summary>
/// Lee las credenciales de la persona y del equipo, y las revisa en la base en cada petición. Por eso desactivar
/// a alguien o desvincular un equipo surte efecto de inmediato.
/// </summary>
public sealed class CredentialHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    CredentialService credentials,
    BusinessDatabase database,
    BusinessContext businessContext,
    CurrentAccess access,
    TimeProvider clock)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "Credenciales";

    /// <summary>Para las conexiones en vivo, que duran más que la petición que las abrió.</summary>
    public const string BusinessClaim = "business";
    public const string DeviceClaim = "device";

    private static readonly TimeSpan RenewInterval = TimeSpan.FromMinutes(1);

    /// <summary>Menos que lo que tarda un "ping", para que el mostrador note a los 30 segundos que cocina no responde.</summary>
    private static readonly TimeSpan SeenInterval = TimeSpan.FromSeconds(5);

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var deviceCredential = credentials.Read(CredentialKind.Device, Request.Cookies[AccessCookies.Device]);
        var sessionCredential = credentials.Read(CredentialKind.Session, Request.Cookies[AccessCookies.Session]);

        // Dos credenciales de negocios distintos nunca se combinan: manda la del equipo.
        if (deviceCredential is not null && sessionCredential is not null && deviceCredential.BusinessId != sessionCredential.BusinessId)
        {
            sessionCredential = null;
        }

        if ((deviceCredential ?? sessionCredential) is not { } any)
        {
            return AuthenticateResult.NoResult();
        }

        await using var db = database.Open(any.BusinessId);
        var found = await db.InTransactionAsync(
            token => LoadAsync(db, deviceCredential?.Hash, sessionCredential?.Hash, token), Context.RequestAborted);
        if (found is not { } current)
        {
            return AuthenticateResult.NoResult();
        }

        businessContext.Use(current.Business.Id);
        access.Set(current.Business, current.Device, current.Person);

        var identity = new ClaimsIdentity(SchemeName);
        identity.AddClaim(new Claim(BusinessClaim, current.Business.Id.ToString()));
        if (current.Device is { } device)
        {
            identity.AddClaim(new Claim(DeviceClaim, device.Id.ToString()));
        }

        if (current.Person is { } person)
        {
            identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, person.StaffMemberId.ToString()));
        }

        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
    }

    private async Task<(AccessBusiness Business, AccessDevice? Device, AccessPerson? Person)?> LoadAsync(
        AppDbContext db, string? deviceHash, string? sessionHash, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        var device = deviceHash is null ? null : await LoadDeviceAsync(db, deviceHash, now, cancellationToken);
        var person = sessionHash is null ? null : await LoadPersonAsync(db, sessionHash, device?.Id, now, cancellationToken);
        if (device is null && person is null)
        {
            return null;
        }

        var business = await db.Set<Business>()
            .Select(entity => new AccessBusiness(
                entity.Id,
                entity.Name,
                entity.Slug,
                entity.Timezone,
                entity.PinEnabled,
                entity.CashierCanRefund,
                entity.CashierSeesDifference))
            .SingleAsync(cancellationToken);
        return (business, device, person);
    }

    private static async Task<AccessDevice?> LoadDeviceAsync(
        AppDbContext db, string hash, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var device = await db.Set<Device>()
            .Where(entity => entity.TokenHash == hash && entity.RevokedAt == null)
            .Select(entity => new { entity.Id, entity.Name, entity.Role, entity.LastSeenAt })
            .SingleOrDefaultAsync(cancellationToken);
        if (device is null)
        {
            return null;
        }

        if (device.LastSeenAt is not { } seen || now - seen >= SeenInterval)
        {
            await db.Set<Device>()
                .Where(entity => entity.Id == device.Id)
                .ExecuteUpdateAsync(set => set.SetProperty(entity => entity.LastSeenAt, now), cancellationToken);
        }

        return new AccessDevice(device.Id, device.Name, device.Role);
    }

    private static async Task<AccessPerson?> LoadPersonAsync(
        AppDbContext db, string hash, Guid? deviceId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        // Una sesión iniciada en un equipo vinculado solo sirve junto con la credencial de ese equipo.
        var row = await (
            from session in db.Set<UserSession>()
            join staff in db.Set<StaffMember>() on session.StaffMemberId equals staff.Id
            join user in db.Set<AppUser>() on session.UserId equals user.Id into users
            from user in users.DefaultIfEmpty()
            where session.TokenHash == hash && session.RevokedAt == null && session.ExpiresAt > now && staff.Active
                && session.DeviceId == deviceId
                && (session.UserId == null || (staff.UserId == session.UserId && session.CreatedAt >= user.PasswordChangedAt))
            select new
            {
                Session = session,
                Staff = staff,
                MustChangePassword = session.UserId != null && user.MustChangePassword,
            })
            .AsNoTracking()
            .SingleOrDefaultAsync(cancellationToken);
        if (row is null)
        {
            return null;
        }

        // En un equipo vinculado, usarla la mantiene viva: vender nunca vuelve a pedir PIN.
        var renewed = now + SessionService.DeviceSessionLifetime;
        if (deviceId is not null && renewed - row.Session.ExpiresAt >= RenewInterval)
        {
            await db.Set<UserSession>()
                .Where(entity => entity.Id == row.Session.Id)
                .ExecuteUpdateAsync(set => set.SetProperty(entity => entity.ExpiresAt, renewed), cancellationToken);
        }

        return new AccessPerson(
            row.Staff.Id,
            row.Session.Id,
            row.Session.UserId,
            row.Staff.Name,
            row.Staff.Color,
            row.Staff.Role,
            row.Session.Method,
            row.Staff.UserId is not null,
            row.Staff.PinHash is not null,
            row.MustChangePassword,
            row.Staff.CanRunSalesDay);
    }
}
