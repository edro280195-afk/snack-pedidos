using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Access;

public enum PinResult
{
    Correct,
    Wrong,
    Locked,
}

/// <summary>PIN de una persona dentro de su negocio. Cinco fallas bloquean 15 minutos a esa persona en ese equipo.</summary>
public sealed class PinService(AppDbContext db, SecretHasher hasher, TimeProvider clock)
{
    private const int MaxAttempts = PasswordService.MaxAttempts;

    public async Task<PinResult> CheckAsync(Guid deviceId, Guid staffMemberId, string pin, CancellationToken cancellationToken)
    {
        var hash = await db.InTransactionAsync(
            token => db.Set<StaffMember>()
                .Where(staff => staff.Id == staffMemberId && staff.Active)
                .Select(staff => staff.PinHash)
                .SingleOrDefaultAsync(token),
            cancellationToken);
        if (hash is null || pin.Length > 16)
        {
            hasher.VerifyNobody(string.Empty);
            return PinResult.Wrong;
        }

        if (!await TakeAttemptAsync(deviceId, staffMemberId, cancellationToken))
        {
            return PinResult.Locked;
        }

        if (!hasher.VerifyPin(hash, staffMemberId, pin))
        {
            return PinResult.Wrong;
        }

        await db.InTransactionAsync(
            token => db.Set<PinAttempt>()
                .Where(attempt => attempt.DeviceId == deviceId && attempt.StaffMemberId == staffMemberId)
                .ExecuteDeleteAsync(token),
            cancellationToken);
        return PinResult.Correct;
    }

    public async Task<bool> SetAsync(Guid staffMemberId, string? pin, CancellationToken cancellationToken)
    {
        var hash = pin is null ? null : hasher.HashPin(staffMemberId, pin);
        var now = clock.GetUtcNow();
        return await db.InTransactionAsync(
            async token =>
            {
                await db.Set<PinAttempt>().Where(attempt => attempt.StaffMemberId == staffMemberId).ExecuteDeleteAsync(token);

                // Quien conocía el PIN anterior no se queda adentro.
                await db.Set<UserSession>()
                    .Where(session => session.StaffMemberId == staffMemberId && session.Method == SignInMethod.Pin && session.RevokedAt == null)
                    .ExecuteUpdateAsync(set => set.SetProperty(session => session.RevokedAt, now), token);
                return await db.Set<StaffMember>()
                    .Where(staff => staff.Id == staffMemberId)
                    .ExecuteUpdateAsync(set => set.SetProperty(staff => staff.PinHash, hash), token);
            },
            cancellationToken) == 1;
    }

    /// <summary>Aparta el intento antes de revisar, en una sola instrucción, para que varios a la vez no pasen de cinco.</summary>
    private async Task<bool> TakeAttemptAsync(Guid deviceId, Guid staffMemberId, CancellationToken cancellationToken)
    {
        var businessId = db.CurrentBusinessId;
        var now = clock.GetUtcNow();
        var lockedUntil = now + PasswordService.LockTime;
        return await db.InTransactionAsync(
            token => db.Database.ExecuteSqlAsync(
                $"""
                INSERT INTO pin_attempt (id, business_id, device_id, staff_member_id, failed_attempts, locked_until)
                VALUES ({Guid.CreateVersion7()}, {businessId}, {deviceId}, {staffMemberId}, 1, NULL)
                ON CONFLICT (business_id, device_id, staff_member_id) DO UPDATE SET
                    failed_attempts = CASE WHEN pin_attempt.failed_attempts + 1 >= {MaxAttempts} THEN 0 ELSE pin_attempt.failed_attempts + 1 END,
                    locked_until = CASE WHEN pin_attempt.failed_attempts + 1 >= {MaxAttempts} THEN {lockedUntil} ELSE NULL END
                WHERE pin_attempt.locked_until IS NULL OR pin_attempt.locked_until <= {now}
                """,
                token),
            cancellationToken) == 1;
    }
}
