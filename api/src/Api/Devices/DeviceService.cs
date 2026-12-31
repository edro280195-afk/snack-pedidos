using Microsoft.EntityFrameworkCore;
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

    /// <summary>Un negocio vincula las pantallas que necesite, también varios mostradores.</summary>
    public async Task<(Guid DeviceId, string Token)> LinkAsync(DeviceRole role, Guid? replacedDeviceId, CancellationToken cancellationToken)
    {
        var businessId = db.CurrentBusinessId ?? throw new InvalidOperationException("No hay un negocio activo.");
        var secret = credentials.Issue(CredentialKind.Device, businessId);
        var deviceId = await db.InTransactionAsync(
            async token =>
            {
                // Una por una, para que dos tabletas vinculadas a la vez no se llamen igual: el corte dice desde cuál se cobró.
                await db.Database.ExecuteSqlAsync($"SELECT 1 FROM business WHERE id = {businessId} FOR UPDATE", token);

                // La misma tableta con otro uso no debe aparecer dos veces en la lista.
                if (replacedDeviceId is { } replaced)
                {
                    await RevokeInTransactionAsync(replaced, token);
                }

                var device = new Device
                {
                    Name = await SuggestNameAsync(role, token),
                    Role = role,
                    Letter = role == DeviceRole.Counter ? await FindFreeLetterAsync(token) : null,
                    TokenHash = secret.Hash,
                    CreatedAt = clock.GetUtcNow(),
                };
                db.Add(device);
                await db.SaveChangesAsync(token);
                return device.Id;
            },
            cancellationToken);
        if (replacedDeviceId is { } previous)
        {
            connections.Drop(previous);
        }

        return (deviceId, secret.Token);
    }

    public async Task<bool> RevokeAsync(Guid deviceId, CancellationToken cancellationToken)
    {
        var revoked = await db.InTransactionAsync(token => RevokeInTransactionAsync(deviceId, token), cancellationToken);
        connections.Drop(deviceId);
        return revoked;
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

    /// <param name="alertToken">Nulo si se apagaron sus avisos.</param>
    /// <returns>Falso si ese equipo no es un mostrador.</returns>
    public Task<bool> SetAlertsAsync(Guid deviceId, string? alertToken, CancellationToken cancellationToken) => db.InTransactionAsync(
        async token =>
        {
            if (alertToken is not null)
            {
                // La misma tableta vinculada otra vez: que no suene dos veces.
                await db.Set<Device>()
                    .Where(device => device.AlertToken == alertToken && device.Id != deviceId)
                    .ExecuteUpdateAsync(set => set.SetProperty(device => device.AlertToken, (string?)null), token);
            }

            return await db.Set<Device>()
                .Where(device => device.Id == deviceId && device.Role == DeviceRole.Counter && device.RevokedAt == null)
                .ExecuteUpdateAsync(set => set.SetProperty(device => device.AlertToken, alertToken), token) == 1;
        },
        cancellationToken);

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

    private async Task<string> FindFreeLetterAsync(CancellationToken cancellationToken)
    {
        var taken = await db.Set<Device>()
            .Where(device => device.Role == DeviceRole.Counter && device.RevokedAt == null)
            .Select(device => device.Letter)
            .ToListAsync(cancellationToken);
        return CounterLetters.All.First(letter => !taken.Contains(letter));
    }

    private async Task<bool> RevokeInTransactionAsync(Guid deviceId, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        await db.Set<UserSession>()
            .Where(session => session.DeviceId == deviceId && session.RevokedAt == null)
            .ExecuteUpdateAsync(set => set.SetProperty(session => session.RevokedAt, now), cancellationToken);
        return await db.Set<Device>()
            .Where(device => device.Id == deviceId && device.RevokedAt == null)
            .ExecuteUpdateAsync(
                set => set.SetProperty(device => device.RevokedAt, now).SetProperty(device => device.AlertToken, (string?)null), cancellationToken) == 1;
    }
}
