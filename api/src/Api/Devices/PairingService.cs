using System.Globalization;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Devices;

public enum PairingState
{
    Waiting,
    Linked,
    Expired,
}

/// <summary>
/// Vincula una tele, donde escribir es incómodo. La tele muestra un código corto y guarda un secreto largo:
/// el código sirve para aprobarla y solo el secreto sirve para recoger la credencial.
/// </summary>
public sealed class PairingService(BusinessDatabase database, CredentialService credentials, TimeProvider clock)
{
    private const int CodeAttempts = 5;
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(10);

    public async Task<PairingStarted> StartAsync(CancellationToken cancellationToken)
    {
        var (secret, _) = credentials.NewSecret();
        for (var attempt = 1; ; attempt++)
        {
            var code = RandomNumberGenerator.GetInt32(1_000_000).ToString("D6", CultureInfo.InvariantCulture);
            var now = clock.GetUtcNow();
            var request = new PairingRequest
            {
                CodeHash = credentials.FingerprintOfCode(code),
                SecretHash = secret.Hash,
                ExpiresAt = now + Lifetime,
            };
            await using var db = database.Open(null);
            try
            {
                await db.InTransactionAsync(
                    async token =>
                    {
                        await db.Set<PairingRequest>()
                            .Where(pending => pending.ApprovedAt == null && pending.ExpiresAt <= now)
                            .ExecuteDeleteAsync(token);
                        db.Add(request);
                        return await db.SaveChangesAsync(token);
                    },
                    cancellationToken);
                return new PairingStarted(request.Id, code, secret.Token, request.ExpiresAt);
            }
            catch (DbUpdateException exception) when (
                attempt < CodeAttempts && exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                // Otra tele ya muestra ese código: se prueba con uno nuevo.
            }
        }
    }

    /// <summary>Aprueba en nombre del negocio activo. Regresa nulo si el código no existe o ya venció.</summary>
    public async Task<Guid?> ApproveAsync(AppDbContext db, DeviceService devices, string code, CancellationToken cancellationToken)
    {
        var codeHash = credentials.FingerprintOfCode(code);
        var now = clock.GetUtcNow();
        return await db.InTransactionAsync<Guid?>(
            async token =>
            {
                // La credencial real nace cuando la tele la recoge. Mientras, esta huella no abre nada.
                var device = new Device
                {
                    Name = await devices.SuggestNameAsync(DeviceRole.Tv, token),
                    Role = DeviceRole.Tv,
                    TokenHash = credentials.NewSecret().Secret.Hash,
                    CreatedAt = now,
                };
                db.Add(device);
                await db.SaveChangesAsync(token);

                var businessId = db.CurrentBusinessId;
                var approved = await db.Set<PairingRequest>()
                    .Where(pending => pending.CodeHash == codeHash && pending.ApprovedAt == null && pending.ExpiresAt > now)
                    .ExecuteUpdateAsync(
                        set => set
                            .SetProperty(pending => pending.BusinessId, businessId)
                            .SetProperty(pending => pending.DeviceId, device.Id)
                            .SetProperty(pending => pending.ApprovedAt, now),
                        token);
                if (approved == 1)
                {
                    return device.Id;
                }

                await db.Set<Device>().Where(entity => entity.Id == device.Id).ExecuteDeleteAsync(token);
                return null;
            },
            cancellationToken);
    }

    public async Task<(PairingState State, string? Token)> ClaimAsync(Guid id, string secret, CancellationToken cancellationToken)
    {
        if (credentials.FingerprintOf(secret) is not { } secretHash)
        {
            return (PairingState.Expired, null);
        }

        var now = clock.GetUtcNow();
        await using var db = database.Open(null);
        var isWaiting = await db.InTransactionAsync(
            token => db.Set<PairingRequest>().AnyAsync(
                pending => pending.Id == id && pending.SecretHash == secretHash && pending.ApprovedAt == null && pending.ExpiresAt > now, token),
            cancellationToken);
        if (isWaiting)
        {
            return (PairingState.Waiting, null);
        }

        var (issued, raw) = credentials.NewSecret();
        var claimed = await db.InTransactionAsync(
            token => db.Database
                .SqlQuery<Guid?>($"SELECT claim_pairing({id}, {secretHash}, {issued.Hash}, {now}) AS \"Value\"")
                .SingleAsync(token),
            cancellationToken);
        return claimed is { } businessId
            ? (PairingState.Linked, credentials.Compose(CredentialKind.Device, businessId, raw))
            : (PairingState.Expired, null);
    }
}
