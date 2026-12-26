using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Sync;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Commands;

/// <summary>
/// Aplica los cambios de un equipo, en orden y una sola vez. La fila del negocio queda bloqueada durante el lote: dos
/// equipos a la vez hacen fila, así que ningún número ni ningún pago se calcula sobre datos viejos.
/// </summary>
public sealed class CommandProcessor(
    AppDbContext db, CurrentAccess access, DeviceNotifier notifier, TimeProvider clock, ILogger<CommandProcessor> logger)
{
    public const int MaxCommands = 100;

    /// <summary>Lo que se guarda de cada comando para poder repetir la misma respuesta.</summary>
    private sealed record StoredResult(
        CommandStatus Status, long? Revision = null, int? Folio = null, string? Code = null, string? Reason = null);

    public async Task<CommandBatchResult> ApplyAsync(IReadOnlyList<CommandEnvelope> commands, CancellationToken cancellationToken)
    {
        var orderIds = new HashSet<Guid>();
        var (before, result) = await db.InTransactionAsync(
            token =>
            {
                // Si la base pide reintentar, el lote empieza de cero.
                orderIds.Clear();
                return ApplyBatchAsync(commands, orderIds, token);
            },
            cancellationToken);
        if (result.Revision > before)
        {
            await notifier.ChangedAsync(access.BusinessId, result.Revision, orderIds);
        }

        return result;
    }

    private async Task<(long Before, CommandBatchResult Result)> ApplyBatchAsync(
        IReadOnlyList<CommandEnvelope> commands, HashSet<Guid> orderIds, CancellationToken cancellationToken)
    {
        var businessId = access.BusinessId;
        var business = await db.Set<Business>()
            .FromSql($"SELECT * FROM business WHERE id = {businessId} FOR UPDATE")
            .AsNoTracking()
            .SingleAsync(cancellationToken);
        var before = business.Revision;
        var now = clock.GetUtcNow();
        var known = await ReadKnownAsync(commands, cancellationToken);
        var people = new Dictionary<Guid, StaffMember?>();
        var results = new List<CommandResult>(commands.Count);

        foreach (var command in commands)
        {
            if (known.TryGetValue(command.CommandId, out var stored))
            {
                results.Add(new CommandResult(
                    command.CommandId, CommandStatus.Duplicate, stored.Status, stored.Revision, stored.Folio, stored.Code, stored.Reason));
                continue;
            }

            if (!people.TryGetValue(command.StaffMemberId, out var person))
            {
                person = await db.Set<StaffMember>().AsNoTracking()
                    .SingleOrDefaultAsync(staff => staff.Id == command.StaffMemberId, cancellationToken);
                people.Add(command.StaffMemberId, person);
            }

            var saved = await ApplyOneAsync(command, business, person, now, orderIds, cancellationToken);
            known.Add(command.CommandId, saved);
            results.Add(new CommandResult(command.CommandId, saved.Status, null, saved.Revision, saved.Folio, saved.Code, saved.Reason));
        }

        if (business.Revision > before)
        {
            await db.Set<Business>().Where(entity => entity.Id == businessId).ExecuteUpdateAsync(
                set => set
                    .SetProperty(entity => entity.Revision, business.Revision)
                    .SetProperty(entity => entity.CatalogRevision, business.CatalogRevision),
                cancellationToken);
        }

        return (before, new CommandBatchResult(now, business.Revision, results));
    }

    private async Task<StoredResult> ApplyOneAsync(
        CommandEnvelope command,
        Business business,
        StaffMember? person,
        DateTimeOffset now,
        HashSet<Guid> orderIds,
        CancellationToken cancellationToken)
    {
        // Un equipo con el reloj adelantado le ganaría siempre a los demás.
        var occurredAt = command.OccurredAt.ToUniversalTime();
        var at = occurredAt > now || occurredAt < business.CreatedAt ? now : occurredAt;
        var revision = business.Revision + 1;

        Rejection? rejection;
        if (person is null)
        {
            rejection = Rejections.PersonNotFound;
        }
        else
        {
            var scope = new CommandScope(db, business, access.RequiredDevice, person, at, revision, command.Type);
            rejection = await RunAsync(scope, command, cancellationToken);
            if (rejection is null)
            {
                var applied = new StoredResult(CommandStatus.Applied, revision, scope.Folio);
                if (await TrySaveAsync(command, person.Id, at, now, applied, cancellationToken))
                {
                    business.Revision = revision;
                    if (scope.CatalogChanged)
                    {
                        business.CatalogRevision = revision;
                    }

                    if (scope.OrderId is { } orderId)
                    {
                        orderIds.Add(orderId);
                    }

                    return applied;
                }

                rejection = Rejections.CouldNotSave;
            }
        }

        // Nada de lo que el comando alcanzó a preparar debe guardarse junto con su rechazo.
        db.ChangeTracker.Clear();
        var rejected = new StoredResult(CommandStatus.Rejected, Code: rejection.Code, Reason: rejection.Reason);
        Remember(command, person?.Id, at, now, rejected);
        await db.SaveChangesAsync(cancellationToken);
        db.ChangeTracker.Clear();
        return rejected;
    }

    private async Task<Rejection?> RunAsync(CommandScope scope, CommandEnvelope command, CancellationToken cancellationToken)
    {
        if (!CommandCatalog.All.TryGetValue(command.Type, out var definition))
        {
            return Rejections.UnknownCommand;
        }

        if (!definition.Devices.Contains(access.RequiredDevice.Role))
        {
            return Rejections.WrongDevice;
        }

        // Lo que alguien hizo antes de perder el acceso sigue valiendo, aunque llegue después.
        if (!scope.Person.Active && !await scope.WasSignedInAsync(cancellationToken))
        {
            return Rejections.PersonNotFound;
        }

        if (definition.Permission is { } permission && !await scope.AllowsAsync(permission, cancellationToken))
        {
            return Rejections.NotAllowed;
        }

        return await definition.ApplyAsync(scope, command.Payload, cancellationToken);
    }

    /// <summary>Si la base rechaza los datos, solo se pierde este comando: EF regresa a como estaba antes de guardarlo.</summary>
    private async Task<bool> TrySaveAsync(
        CommandEnvelope command, Guid staffMemberId, DateTimeOffset at, DateTimeOffset now, StoredResult result, CancellationToken cancellationToken)
    {
        Remember(command, staffMemberId, at, now, result);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            db.ChangeTracker.Clear();
            return true;
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException { SqlState: ['2', '2' or '3', ..] } problem)
        {
            logger.LogError("La base rechazó un {Type}: {SqlState} {Constraint}", command.Type, problem.SqlState, problem.ConstraintName);
            return false;
        }
    }

    private void Remember(CommandEnvelope command, Guid? staffMemberId, DateTimeOffset at, DateTimeOffset now, StoredResult result) =>
        db.Add(new ProcessedCommand
        {
            CommandId = command.CommandId,
            DeviceId = access.RequiredDevice.Id,
            StaffMemberId = staffMemberId,
            Type = CommandCatalog.All.ContainsKey(command.Type) ? command.Type : "unknown",
            OccurredAt = at,
            Result = JsonSerializer.Serialize(result, CommandJson.Options),
            CreatedAt = now,
        });

    private async Task<Dictionary<Guid, StoredResult>> ReadKnownAsync(
        IReadOnlyList<CommandEnvelope> commands, CancellationToken cancellationToken)
    {
        var ids = commands.Select(command => command.CommandId).ToList();
        var known = await db.Set<ProcessedCommand>().AsNoTracking()
            .Where(processed => ids.Contains(processed.CommandId))
            .Select(processed => new { processed.CommandId, processed.Result })
            .ToListAsync(cancellationToken);
        return known.ToDictionary(
            processed => processed.CommandId,
            processed => JsonSerializer.Deserialize<StoredResult>(processed.Result, CommandJson.Options)!);
    }
}
