using Microsoft.EntityFrameworkCore;
using Npgsql;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Devices;

/// <summary>Equipos del negocio activo.</summary>
public sealed class DeviceService(
    AppDbContext db, CredentialService credentials, DeviceConnections connections, TimeProvider clock)
{
    public const int MaxNameLength = 30;

    /// <returns>Nulo si se pidió un mostrador y el negocio ya tiene otro.</returns>
    public async Task<(Guid DeviceId, string Token)?> LinkAsync(DeviceRole role, Guid? replacedDeviceId, CancellationToken cancellationToken)
    {
        try
        {
            var linked = await LinkInTransactionAsync(role, replacedDeviceId, cancellationToken);
            if (linked is not null && replacedDeviceId is { } replaced)
            {
                connections.Drop(replaced);
            }

            return linked;
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException { ConstraintName: "ix_device_only_one_counter" })
        {
            // Dos tabletas se vincularon al mismo tiempo: la base dejó pasar solo a la primera.
            return null;
        }
    }

    public async Task<bool> RevokeAsync(Guid deviceId, CancellationToken cancellationToken)
    {
        var revoked = await db.InTransactionAsync(token => RevokeInTransactionAsync(deviceId, token), cancellationToken);
        connections.Drop(deviceId);
        return revoked;
    }

    private async Task<(Guid DeviceId, string Token)?> LinkInTransactionAsync(
        DeviceRole role, Guid? replacedDeviceId, CancellationToken cancellationToken)
    {
        var businessId = db.CurrentBusinessId ?? throw new InvalidOperationException("No hay un negocio activo.");
        var secret = credentials.Issue(CredentialKind.Device, businessId);
        var deviceId = await db.InTransactionAsync<Guid?>(
            async token =>
            {
                if (role == DeviceRole.Counter && await db.Set<Device>().AnyAsync(
                    device => device.Role == DeviceRole.Counter && device.RevokedAt == null && device.Id != replacedDeviceId, token))
                {
                    return null;
                }

                // La misma tableta con otro uso no debe aparecer dos veces en la lista.
                if (replacedDeviceId is { } replaced)
                {
                    await RevokeInTransactionAsync(replaced, token);
                }

                var device = new Device
                {
                    Name = await SuggestNameAsync(role, token),
                    Role = role,
                    TokenHash = secret.Hash,
                    CreatedAt = clock.GetUtcNow(),
                };
                db.Add(device);
                await db.SaveChangesAsync(token);
                return device.Id;
            },
            cancellationToken);
        return deviceId is { } id ? (id, secret.Token) : null;
    }

    public Task<int> EndSessionAsync(Guid sessionId, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        return db.InTransactionAsync(
            token => db.Set<UserSession>()
                .Where(session => session.Id == sessionId && session.RevokedAt == null)
                .ExecuteUpdateAsync(set => set.SetProperty(session => session.RevokedAt, now), token),
            cancellationToken);
    }

    /// <summary>"Mostrador", "Mostrador 2"… El dueño puede cambiarlo después.</summary>
    public async Task<string> SuggestNameAsync(DeviceRole role, CancellationToken cancellationToken)
    {
        var name = role switch
        {
            DeviceRole.Counter => "Mostrador",
            DeviceRole.Kitchen => "Cocina",
            DeviceRole.Tv => "Tele",
            _ => "Administración",
        };
        var taken = await db.Set<Device>()
            .Where(device => device.RevokedAt == null)
            .Select(device => device.Name)
            .ToListAsync(cancellationToken);
        return Enumerable.Range(1, taken.Count + 1)
            .Select(number => number == 1 ? name : $"{name} {number}")
            .First(candidate => !taken.Contains(candidate, StringComparer.CurrentCultureIgnoreCase));
    }

    private async Task<bool> RevokeInTransactionAsync(Guid deviceId, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        await db.Set<UserSession>()
            .Where(session => session.DeviceId == deviceId && session.RevokedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(session => session.RevokedAt, now), cancellationToken);
        return await db.Set<Device>()
            .Where(device => device.Id == deviceId && device.RevokedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(device => device.RevokedAt, now), cancellationToken) == 1;
    }
}
