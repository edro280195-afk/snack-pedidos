using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Platform;

/// <summary>
/// Las sesiones del panel de plataforma. Duran una jornada y nunca se recuerdan. Su cookie solo viaja a las rutas del
/// panel, y la app instalada en una tableta no puede abrir una.
/// </summary>
public sealed class PlatformSessions(BusinessDatabase database, CredentialService credentials, TimeProvider clock)
{
    public const string Cookie = "al_platform";
    private static readonly TimeSpan Lifetime = TimeSpan.FromHours(8);

    public async Task StartAsync(HttpResponse response, Guid userId, CancellationToken cancellationToken)
    {
        var (secret, _) = credentials.NewSecret();
        var now = clock.GetUtcNow();
        await using var db = database.Open(null);
        await db.InTransactionAsync(
            async token =>
            {
                await db.Set<PlatformSession>().Where(session => session.UserId == userId && session.ExpiresAt <= now).ExecuteDeleteAsync(token);
                db.Add(new PlatformSession { UserId = userId, TokenHash = secret.Hash, CreatedAt = now, ExpiresAt = now + Lifetime });
                return await db.SaveChangesAsync(token);
            },
            cancellationToken);
        response.Cookies.Append(Cookie, secret.Token, Options);
    }

    public async Task<PlatformAdmin?> FindAsync(HttpRequest request, CancellationToken cancellationToken)
    {
        if (AccessTokens.ComesFromInstalledApp(request) || credentials.FingerprintOf(request.Cookies[Cookie]) is not { } hash)
        {
            return null;
        }

        var now = clock.GetUtcNow();
        await using var db = database.Open(null);
        return await db.InTransactionAsync(
            token => (
                from session in db.Set<PlatformSession>()
                join user in db.Set<AppUser>() on session.UserId equals user.Id
                where session.TokenHash == hash && session.RevokedAt == null && session.ExpiresAt > now
                    && user.IsPlatformAdmin && session.CreatedAt >= user.PasswordChangedAt
                select new PlatformAdmin(user.Id, user.Username, session.Id, hash, user.MustChangePassword))
                .SingleOrDefaultAsync(token),
            cancellationToken);
    }

    public async Task EndAsync(HttpContext http, CancellationToken cancellationToken)
    {
        if (await FindAsync(http.Request, cancellationToken) is { } admin)
        {
            var now = clock.GetUtcNow();
            await using var db = database.Open(null);
            await db.InTransactionAsync(
                token => db.Set<PlatformSession>()
                    .Where(session => session.Id == admin.SessionId)
                    .ExecuteUpdateAsync(set => set.SetProperty(session => session.RevokedAt, now), token),
                cancellationToken);
        }

        http.Response.Cookies.Delete(Cookie, Options);
    }

    private static CookieOptions Options => new()
    {
        HttpOnly = true,
        Secure = true,
        SameSite = SameSiteMode.Strict,
        Path = PlatformEndpoints.BasePath,
        IsEssential = true,
    };
}
