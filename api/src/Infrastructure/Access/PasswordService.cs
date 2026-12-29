using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Infrastructure.Access;

/// <summary>Revisa y cambia contraseñas. El usuario es de la plataforma, por eso no usa un negocio.</summary>
public sealed class PasswordService(BusinessDatabase database, SecretHasher hasher, CredentialService credentials, TimeProvider clock)
{
    public const int MaxAttempts = 5;
    public static readonly TimeSpan LockTime = TimeSpan.FromMinutes(15);
    private static readonly TimeSpan ResetLifetime = TimeSpan.FromHours(1);

    /// <summary>
    /// Un turno a la vez por usuario. El intento se aparta antes de revisar: sin turnos, cinco equipos que entran juntos con
    /// la contraseña correcta bloquean al sexto. Varios usuarios pueden compartir fila, y solo se esperan un momento.
    /// </summary>
    private readonly SemaphoreSlim[] turns = [.. Enumerable.Range(0, 256).Select(_ => new SemaphoreSlim(1))];

    /// <summary>
    /// Regresa el usuario solo si la contraseña es correcta y no está bloqueado. Quien llama debe dar siempre
    /// el mismo mensaje: decir "bloqueado" revelaría que el usuario existe.
    /// </summary>
    public async Task<AppUser?> SignInAsync(string username, string password, CancellationToken cancellationToken)
    {
        var name = UsernameRules.Normalize(username);
        var turn = turns[(uint)name.GetHashCode(StringComparison.Ordinal) % turns.Length];
        await turn.WaitAsync(cancellationToken);
        try
        {
            return await CheckAsync(name, password, cancellationToken);
        }
        finally
        {
            turn.Release();
        }
    }

    private async Task<AppUser?> CheckAsync(string username, string password, CancellationToken cancellationToken)
    {
        var isTooLong = password.Length > PasswordRules.MaxLength;
        await using var db = database.Open(null);
        var user = await TakeAttemptAsync(db, username, cancellationToken);
        if (user is null || isTooLong)
        {
            hasher.VerifyNobody(isTooLong ? string.Empty : password);
            return null;
        }

        if (!hasher.VerifyPassword(user.PasswordHash, password))
        {
            return null;
        }

        await db.InTransactionAsync(
            token => db.Set<AppUser>().Where(entity => entity.Id == user.Id).ExecuteUpdateAsync(
                set => set.SetProperty(entity => entity.FailedAttempts, 0).SetProperty(entity => entity.LockedUntil, (DateTimeOffset?)null),
                token),
            cancellationToken);
        return user;
    }

    /// <summary>Guarda la contraseña nueva. Todas las sesiones anteriores del usuario dejan de servir, en cualquier negocio.</summary>
    public async Task ChangeAsync(Guid userId, string newPassword, bool isTemporary, CancellationToken cancellationToken)
    {
        var hash = hasher.HashPassword(newPassword);
        var now = clock.GetUtcNow();
        await using var db = database.Open(null);
        await db.InTransactionAsync(
            async token =>
            {
                await db.Set<PasswordReset>()
                    .Where(reset => reset.UserId == userId && reset.UsedAt == null)
                    .ExecuteUpdateAsync(set => set.SetProperty(reset => reset.UsedAt, now), token);
                return await db.Set<AppUser>().Where(user => user.Id == userId).ExecuteUpdateAsync(
                    set => set
                        .SetProperty(user => user.PasswordHash, hash)
                        .SetProperty(user => user.MustChangePassword, isTemporary)
                        .SetProperty(user => user.PasswordChangedAt, now)
                        .SetProperty(user => user.FailedAttempts, 0)
                        .SetProperty(user => user.LockedUntil, (DateTimeOffset?)null),
                    token);
            },
            cancellationToken);
    }

    /// <summary>Crea un enlace de un solo uso. El anterior, si había, deja de servir.</summary>
    public async Task<string> CreateResetAsync(Guid userId, CancellationToken cancellationToken)
    {
        var (secret, _) = credentials.NewSecret();
        var now = clock.GetUtcNow();
        await using var db = database.Open(null);
        await db.InTransactionAsync(
            async token =>
            {
                await db.Set<PasswordReset>()
                    .Where(reset => reset.UserId == userId && reset.UsedAt == null)
                    .ExecuteUpdateAsync(set => set.SetProperty(reset => reset.UsedAt, now), token);
                db.Add(new PasswordReset { UserId = userId, TokenHash = secret.Hash, ExpiresAt = now + ResetLifetime });
                return await db.SaveChangesAsync(token);
            },
            cancellationToken);
        return secret.Token;
    }

    /// <summary>Usuario dueño de un enlace vigente, o nulo si venció, ya se usó o no existe.</summary>
    public async Task<AppUser?> FindResetAsync(string? resetToken, CancellationToken cancellationToken)
    {
        if (credentials.FingerprintOf(resetToken) is not { } hash)
        {
            return null;
        }

        var now = clock.GetUtcNow();
        await using var db = database.Open(null);
        return await db.InTransactionAsync(
            token => db.Set<PasswordReset>()
                .Where(reset => reset.TokenHash == hash && reset.UsedAt == null && reset.ExpiresAt > now)
                .Join(db.Set<AppUser>(), reset => reset.UserId, user => user.Id, (_, user) => user)
                .AsNoTracking()
                .SingleOrDefaultAsync(token),
            cancellationToken);
    }

    /// <summary>
    /// Aparta un intento antes de revisar la contraseña. Contarlo después dejaría pasar más de cinco si llegan a la vez.
    /// Hace los mismos viajes a la base exista o no el usuario. Regresa nulo si no existe o está bloqueado.
    /// </summary>
    private async Task<AppUser?> TakeAttemptAsync(AppDbContext db, string username, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        DateTimeOffset? lockedUntil = now + LockTime;
        return await db.InTransactionAsync(
            async token =>
            {
                var taken = await db.Set<AppUser>()
                    .Where(user => user.Username == username && (user.LockedUntil == null || user.LockedUntil <= now))
                    .ExecuteUpdateAsync(
                        set => set
                            .SetProperty(user => user.LockedUntil, user => user.FailedAttempts + 1 >= MaxAttempts ? lockedUntil : null)
                            .SetProperty(user => user.FailedAttempts, user => user.FailedAttempts + 1 >= MaxAttempts ? 0 : user.FailedAttempts + 1),
                        token);
                var user = await db.Set<AppUser>().AsNoTracking().SingleOrDefaultAsync(entity => entity.Username == username, token);
                return taken == 1 ? user : null;
            },
            cancellationToken);
    }
}
