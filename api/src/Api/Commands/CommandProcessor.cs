using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Customers;
using SnackPedidos.Api.Devices;
using SnackPedidos.Api.Supplies;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Sync;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Commands;

/// <summary>
/// Aplica los cambios de un equipo, en orden y una sola vez. La fila del negocio queda bloqueada durante cada turno: dos
/// equipos a la vez hacen fila, así que ningún número ni ningún pago se calcula sobre datos viejos.
/// </summary>
public sealed class CommandProcessor(
    AppDbContext db,
    CurrentAccess access,
    DeviceNotifier notifier,
    OrderPageUpdates pages,
    NoticeSender notices,
    PickupWatch pickups,
    CounterCalls calls,
    PlanTerms terms,
    TimeProvider clock,
    ILogger<CommandProcessor> logger)
{
    public const int MaxCommands = 100;

    /// <summary>
    /// Cuántos se guardan de un jalón. Una tableta que regresa con cien ventas las manda juntas: entre turno y turno dejan
    /// pasar a los demás equipos del negocio, que no pueden esperar a que termine para cobrar.
    /// </summary>
    public const int CommandsPerTurn = 10;

    /// <summary>Lo que se guarda de cada comando para poder repetir la misma respuesta.</summary>
    private sealed record StoredResult(
        CommandStatus Status, long? Revision = null, int? Folio = null, string? Code = null, string? Reason = null);

    /// <summary>De quién hay que avisar cuando el lote ya quedó guardado.</summary>
    private sealed class Outcome
    {
        public HashSet<Guid> OrderIds { get; } = [];

        /// <summary>Lo de la app que se acaba de aceptar o rechazar.</summary>
        public HashSet<Guid> AnsweredPickups { get; } = [];

        public HashSet<Guid> Restocked { get; } = [];

        public bool CatalogChanged { get; set; }

        /// <summary>A qué hora toca mandar "¡Antojo listo!". Todos los del lote salen juntos.</summary>
        public DateTimeOffset? NoticesDue { get; set; }
    }

    /// <param name="confirmed">Quien acaba de comprobar que es quien dice, si no tiene su sesión abierta en el equipo.</param>
    public async Task<CommandBatchResult> ApplyAsync(
        IReadOnlyList<CommandEnvelope> commands, CancellationToken cancellationToken, Guid? confirmed = null)
    {
        var results = new List<CommandResult>(commands.Count);
        CommandBatchResult? last = null;
        foreach (var turn in commands.Chunk(CommandsPerTurn))
        {
            // Si algo falla a medio lote, lo guardado se queda: el equipo repite el lote y lo ya aplicado no se aplica otra vez.
            last = await ApplyTurnAsync(turn, confirmed, cancellationToken);
            results.AddRange(last.Results);
        }

        return last is null
            ? throw new ArgumentException("El lote no trae cambios", nameof(commands))
            : last with { Results = results };
    }

    private async Task<CommandBatchResult> ApplyTurnAsync(
        IReadOnlyList<CommandEnvelope> commands, Guid? confirmed, CancellationToken cancellationToken)
    {
        // Si la base pide reintentar, el turno empieza de cero.
        var (before, result, outcome) = await db.InTransactionAsync(token => ApplyBatchAsync(commands, confirmed, token), cancellationToken);
        if (result.Revision > before)
        {
            await notifier.ChangedAsync(access.BusinessId, result.Revision, outcome.OrderIds);
            pages.Changed(access.BusinessId, [.. outcome.OrderIds, .. outcome.AnsweredPickups], everyone: outcome.CatalogChanged);
        }

        if (outcome.NoticesDue is { } due)
        {
            notices.Schedule(access.BusinessId, due);
        }

        if (outcome.AnsweredPickups.Count > 0)
        {
            pickups.TellAnswers(access.BusinessId);
            calls.Hush(access.BusinessId, [.. outcome.AnsweredPickups]);
        }

        return result;
    }

    private async Task<(long Before, CommandBatchResult Result, Outcome Outcome)> ApplyBatchAsync(
        IReadOnlyList<CommandEnvelope> commands, Guid? confirmed, CancellationToken cancellationToken)
    {
        var outcome = new Outcome();
        var business = await BusinessRow.LockAsync(db, access.BusinessId, cancellationToken);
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

            var saved = await ApplyOneAsync(command, business, person, confirmed, now, outcome, cancellationToken);
            known.Add(command.CommandId, saved);
            results.Add(new CommandResult(command.CommandId, saved.Status, null, saved.Revision, saved.Folio, saved.Code, saved.Reason));
        }

        if (business.Revision > before)
        {
            await StockWatch.UpdateAsync(db, now, outcome.Restocked, cancellationToken);
            await BusinessRow.SaveRevisionAsync(db, business, cancellationToken);
        }

        return (before, new CommandBatchResult(now, business.Revision, results), outcome);
    }

    private async Task<StoredResult> ApplyOneAsync(
        CommandEnvelope command,
        Business business,
        StaffMember? person,
        Guid? confirmed,
        DateTimeOffset now,
        Outcome outcome,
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
            var scope = new CommandScope(
                db, business, access.RequiredDevice, person, at, revision, command.Type, justConfirmed: person.Id == confirmed, terms);
            rejection = await RunAsync(scope, command, cancellationToken);
            if (rejection is null)
            {
                var applied = new StoredResult(CommandStatus.Applied, revision, scope.Folio);
                var noticesDue = await NoticePlanner.UpdateAsync(db, now, cancellationToken);
                await StockUsage.RegisterAsync(db, person.Id, at, cancellationToken);
                if (await TrySaveAsync(command, person.Id, at, now, applied, cancellationToken))
                {
                    business.Revision = revision;
                    if (scope.CatalogChanged)
                    {
                        business.CatalogRevision = revision;
                        outcome.CatalogChanged = true;
                    }

                    if (scope.OrderId is { } orderId)
                    {
                        outcome.OrderIds.Add(orderId);
                    }

                    outcome.AnsweredPickups.UnionWith(scope.AnsweredPickups);
                    outcome.Restocked.UnionWith(scope.Restocked);
                    outcome.NoticesDue = noticesDue ?? outcome.NoticesDue;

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
