using System.Linq.Expressions;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SnackPedidos.Api.Customers;
using SnackPedidos.Api.Platform;
using SnackPedidos.Api.Sync;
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
        // La página del cliente nunca usa la sesión del negocio. Si el dueño de una tienda abre el pedido de otra en el
        // mismo navegador, manda el enlace. El panel de plataforma tampoco: tiene la suya.
        if (Request.Path.StartsWithSegments(CustomerEndpoints.BasePath) || Request.Path.StartsWithSegments(OrderHub.Path)
            || Request.Path.StartsWithSegments(PlatformEndpoints.BasePath))
        {
            return AuthenticateResult.NoResult();
        }

        if (AccessTokens.ComesFromInstalledApp(Request) && Request.Path.StartsWithSegments(DeviceHub.Path))
        {
            return await OpenLiveAsync();
        }

        var deviceCredential = credentials.Read(CredentialKind.Device, AccessTokens.Read(Request, AccessTokens.Device));
        var sessionCredential = credentials.Read(CredentialKind.Session, AccessTokens.Read(Request, AccessTokens.Session));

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
        return found is { } current ? Accept(current) : AuthenticateResult.NoResult();
    }

    /// <summary>
    /// Una conexión en vivo no puede llevar encabezados propios: su credencial iría en la dirección, que se queda en los
    /// registros. Por eso la app instalada pide antes un pase que dura un minuto y no sirve para nada más.
    /// </summary>
    private async Task<AuthenticateResult> OpenLiveAsync()
    {
        var bearer = Request.Headers.Authorization.ToString();
        var pass = bearer.StartsWith("Bearer ", StringComparison.Ordinal) ? bearer["Bearer ".Length..] : Request.Query["access_token"].ToString();
        if (credentials.ReadLivePass(pass, clock.GetUtcNow()) is not { } opened)
        {
            return AuthenticateResult.NoResult();
        }

        await using var db = database.Open(opened.BusinessId);
        var found = await db.InTransactionAsync<(AccessBusiness, AccessDevice?, AccessPerson?)?>(
            async token => await LoadDeviceAsync(db, device => device.Id == opened.DeviceId, clock.GetUtcNow(), token) is { } device
                ? (await LoadBusinessAsync(db, token), device, null)
                : null,
            Context.RequestAborted);
        return found is { } current ? Accept(current) : AuthenticateResult.NoResult();
    }

    private AuthenticateResult Accept((AccessBusiness Business, AccessDevice? Device, AccessPerson? Person) current)
    {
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
        var device = deviceHash is null
            ? null
            : await LoadDeviceAsync(db, device => device.TokenHash == deviceHash, now, cancellationToken);
        var person = sessionHash is null ? null : await LoadPersonAsync(db, sessionHash, device?.Id, now, cancellationToken);
        if (device is null && person is null)
        {
            return null;
        }

        return (await LoadBusinessAsync(db, cancellationToken), device, person);
    }

    private static Task<AccessBusiness> LoadBusinessAsync(AppDbContext db, CancellationToken cancellationToken) =>
        db.Set<Business>()
            .Select(entity => new AccessBusiness(
                entity.Id,
                entity.Name,
                entity.Slug,
                entity.Timezone,
                entity.PinEnabled,
                entity.CashierCanRefund,
                entity.CashierSeesDifference,
                new PlanState(entity.PlanStatus, entity.TrialEndsAt, entity.PaidUntil, entity.Timezone),
                entity.PracticeEndedAt == null,
                entity.OnboardingStep))
            .SingleAsync(cancellationToken);

    private static async Task<AccessDevice?> LoadDeviceAsync(
        AppDbContext db, Expression<Func<Device, bool>> isTheOne, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var device = await db.Set<Device>()
            .Where(isTheOne)
            .Where(entity => entity.RevokedAt == null)
            .Select(entity => new { entity.Id, entity.Name, entity.Role, entity.Letter, entity.LastSeenAt })
            .SingleOrDefaultAsync(cancellationToken);
        if (device is null)
        {
            return null;
        }

        var stale = now - SeenInterval;
        if (device.LastSeenAt is not { } seen || seen <= stale)
        {
            // Si otra petición del mismo equipo ya lo está anotando, no se le espera: vender no hace fila por esto.
            await db.Database.ExecuteSqlAsync(
                $"""
                UPDATE device SET last_seen_at = {now}
                WHERE id = (
                    SELECT id FROM device
                    WHERE business_id = {db.CurrentBusinessId} AND id = {device.Id} AND (last_seen_at IS NULL OR last_seen_at <= {stale})
                    FOR UPDATE SKIP LOCKED)
                """,
                cancellationToken);
        }

        return new AccessDevice(device.Id, device.Name, device.Role, device.Letter);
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
            await db.Database.ExecuteSqlAsync(
                $"""
                UPDATE user_session SET expires_at = {renewed}
                WHERE id = (
                    SELECT id FROM user_session
                    WHERE business_id = {db.CurrentBusinessId} AND id = {row.Session.Id} AND revoked_at IS NULL
                    FOR UPDATE SKIP LOCKED)
                """,
                cancellationToken);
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
