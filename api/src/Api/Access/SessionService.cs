using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Access;

/// <summary>Abre sesiones y decide cuánto duran.</summary>
public sealed class SessionService(BusinessDatabase database, CredentialService credentials, TimeProvider clock)
{
    /// <summary>En un equipo vinculado se cuenta desde el último uso, para cubrir turnos que cruzan la medianoche.</summary>
    public static readonly TimeSpan DeviceSessionLifetime = TimeSpan.FromHours(18);

    private static readonly TimeSpan TrustedLifetime = TimeSpan.FromDays(30);
    private static readonly TimeSpan ShortLifetime = TimeSpan.FromHours(12);

    /// <summary>Una tableta que estuvo sin internet puede mandar tarde lo que alguien hizo antes de salir.</summary>
    private static readonly TimeSpan EndedRetention = TimeSpan.FromDays(7);

    public async Task StartAsync(
        HttpResponse response, Guid businessId, Guid staffMemberId, Guid? userId, Guid? deviceId, bool remember, CancellationToken cancellationToken)
    {
        var secret = credentials.Issue(CredentialKind.Session, businessId);
        var now = clock.GetUtcNow();
        var lifetime = deviceId is not null ? DeviceSessionLifetime : remember ? TrustedLifetime : ShortLifetime;

        await using var db = database.Open(businessId);
        await db.InTransactionAsync(
            async token =>
            {
                // Las sesiones que terminaron hace días no aportan nada: se van cuando la persona vuelve a entrar.
                var forgotten = now - EndedRetention;
                await db.Set<UserSession>()
                    .Where(session => session.StaffMemberId == staffMemberId && (session.ExpiresAt <= forgotten || session.RevokedAt <= forgotten))
                    .ExecuteDeleteAsync(token);
                db.Add(new UserSession
                {
                    UserId = userId,
                    StaffMemberId = staffMemberId,
                    DeviceId = deviceId,
                    Method = userId is null ? SignInMethod.Pin : SignInMethod.Password,
                    TokenHash = secret.Hash,
                    CreatedAt = now,
                    ExpiresAt = now + lifetime,
                });
                return await db.SaveChangesAsync(token);
            },
            cancellationToken);

        // Una tableta que se desvinculó conserva su credencial vieja y estorbaría a esta sesión.
        if (deviceId is null)
        {
            AccessCookies.Clear(response, AccessCookies.Device);
        }

        AccessCookies.SetSession(response, secret.Token, deviceId is not null || remember ? TrustedLifetime : null);
    }
}
