using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Api.Commands;

/// <summary>
/// La respuesta de la tienda a lo que alguien ordenó desde la app. Al aceptarlo nace el pedido, con el mismo identificador
/// y el mismo enlace que ya tiene el cliente.
/// </summary>
internal static class PickupCommands
{
    /// <summary>Lo que lee el cliente si la caja se cerró sin contestarle.</summary>
    private const string ClosedReason = "La tienda ya cerró";

    public static async Task<Rejection?> AcceptAsync(CommandScope scope, PickupAcceptPayload payload, CancellationToken cancellationToken)
    {
        if (payload.OrderId == Guid.Empty || payload.Folio <= 0 || !PickupRequest.AreMinutesValid(payload.Minutes)
            || !(payload.FolioLetter is null || CounterLetters.IsValid(payload.FolioLetter)))
        {
            return Rejections.InvalidPayload;
        }

        if (await FindAsync(scope, payload.OrderId, cancellationToken) is not { } pickup)
        {
            return Rejections.PickupNotFound;
        }

        if (await scope.FindOpenDayAsync(cancellationToken) is not { } day)
        {
            return Rejections.DayNotOpen;
        }

        if (pickup.Accept(payload.Minutes, scope.Person.Id, scope.At) is { } rejection)
        {
            return rejection;
        }

        var folio = await OrderCommands.FindFreeFolioAsync(scope, day.Id, payload.Folio, payload.FolioLetter, cancellationToken);
        var ticket = OrderTicket.StartPickup(
            new NewOrder(pickup.Id, day.Id, folio, payload.FolioLetter, pickup.PublicToken, pickup.CustomerName, day.IsPractice),
            pickup.Items,
            pickup.PromisedAt!.Value,
            await scope.GetActorAsync(cancellationToken));

        // Así le llega "¡Antojo listo!" sin que tenga que pedirlo otra vez.
        if (pickup.VisitorId is { } visitorId)
        {
            scope.Db.Add(new OrderFollower { OrderId = pickup.Id, VisitorId = visitorId });
        }

        scope.Folio = folio;
        scope.AnsweredPickups.Add(pickup.Id);
        scope.Save(
            ticket,
            saved => $"Aceptó el pedido de la app: {OrderCommands.Plural(saved.Items.Count)} por {CommandText.Money(saved.Total)}, en {payload.Minutes} minutos");
        return null;
    }

    public static async Task<Rejection?> RejectAsync(CommandScope scope, PickupRejectPayload payload, CancellationToken cancellationToken)
    {
        if (!CommandText.TryClean(payload.Reason, CommandText.MaxReason, out var reason))
        {
            return Rejections.InvalidPayload;
        }

        if (await FindAsync(scope, payload.OrderId, cancellationToken) is not { } pickup)
        {
            return Rejections.PickupNotFound;
        }

        if (pickup.Reject(reason, scope.Person.Id, scope.At) is { } rejection)
        {
            return rejection;
        }

        scope.AnsweredPickups.Add(pickup.Id);
        return payload.BlockCustomer ? await BlockAsync(scope, pickup.Id, cancellationToken) : null;
    }

    /// <summary>
    /// El corte no se detiene por lo que falte de contestar: a cada quien se le dice que ya cerraron. Como tampoco queda
    /// nada por entregar, los teléfonos ya no hacen falta y se borran.
    /// </summary>
    public static async Task CloseAsync(CommandScope scope, CancellationToken cancellationToken)
    {
        var pending = await scope.Db.Set<PickupRequest>()
            .Where(pickup => pickup.Status == PickupStatus.Pending)
            .ToListAsync(cancellationToken);
        foreach (var pickup in pending.Where(pickup => pickup.Reject(ClosedReason, scope.Person.Id, scope.At) is null))
        {
            scope.AnsweredPickups.Add(pickup.Id);
        }

        await scope.Db.Set<PickupRequest>().Where(pickup => pickup.Phone != null)
            .ExecuteUpdateAsync(set => set.SetProperty(pickup => pickup.Phone, (string?)null), cancellationToken);
    }

    /// <summary>Deja de recibirle pedidos a quien mandó uno desde la app. En los del mostrador no hay a quién.</summary>
    public static async Task<Rejection?> BlockAsync(CommandScope scope, Guid orderId, CancellationToken cancellationToken)
    {
        if (await FindAsync(scope, orderId, cancellationToken) is { } pickup)
        {
            scope.Db.Add(new CustomerBlock
            {
                Id = pickup.Id,
                VisitorId = pickup.VisitorId,
                PhoneHash = pickup.PhoneHash,
                CustomerName = pickup.CustomerName,
                CreatedAt = scope.At,
                CreatedBy = scope.Person.Id,
            });
        }

        return null;
    }

    public static async Task<Rejection?> UnblockAsync(CommandScope scope, Guid orderId, CancellationToken cancellationToken)
    {
        if (await scope.Db.Set<CustomerBlock>().SingleOrDefaultAsync(block => block.Id == orderId, cancellationToken) is { } block)
        {
            scope.Db.Remove(block);
        }

        return null;
    }

    private static Task<PickupRequest?> FindAsync(CommandScope scope, Guid id, CancellationToken cancellationToken) =>
        scope.Db.Set<PickupRequest>().SingleOrDefaultAsync(pickup => pickup.Id == id, cancellationToken);
}
