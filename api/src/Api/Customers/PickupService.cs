using System.Buffers.Text;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Devices;
using SnackPedidos.Api.Schedules;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Customers;

/// <summary>
/// "Pide y recoge". Guarda lo que alguien ordenó desde la app hasta que la tienda conteste. No toca pedidos ni caja: eso
/// pasa en el mostrador, con un comando.
/// </summary>
public sealed class PickupService(
    AppDbContext db,
    CustomerAccess access,
    VisitorService visitors,
    CredentialService credentials,
    OpeningHoursService hours,
    PlanTerms terms,
    DeviceNotifier notifier,
    OrderPageUpdates pages,
    PickupWatch watch,
    CounterCalls calls,
    TimeProvider clock)
{
    /// <summary>Con tantos sin contestar, uno más no se vería. También detiene a quien quiera llenar la pantalla de una tienda.</summary>
    private const int MaxWaiting = 20;

    private const int TokenBytes = 16;

    /// <param name="PhoneHash">Con él se reconoce a la misma persona en otro celular.</param>
    private sealed record Customer(string Name, string Phone, string PhoneHash);

    /// <param name="Revision">Nulo si ya se había guardado y solo se está repitiendo.</param>
    private sealed record Placed(PickupRequest? Pickup = null, long? Revision = null, Rejection? Rejection = null);

    /// <returns>El enlace para seguirlo, o el motivo por el que no se pudo.</returns>
    public async Task<(string? Token, Rejection? Rejection)> PlaceAsync(PlacePickupRequest request, CancellationToken cancellationToken)
    {
        if (request.Items.Count is 0 or > PickupRequest.MaxItems)
        {
            return (null, request.Items.Count == 0 ? Rejections.OrderEmpty : Rejections.InvalidPayload);
        }

        if (!CommandText.TryClean(request.CustomerName, CommandText.MaxCustomerName, out var name))
        {
            return (null, Rejections.InvalidPayload);
        }

        if (name is null)
        {
            return (null, Rejections.NameMissing);
        }

        if (!PhoneNumber.TryRead(request.Phone, out var phone))
        {
            return (null, Rejections.PhoneInvalid);
        }

        var customer = new Customer(name, phone, credentials.FingerprintOfPhone(access.BusinessId, phone));
        var placed = await visitors.WithVisitorAsync((visitor, _, token) => ApplyAsync(request, customer, visitor, token), cancellationToken);
        if (placed is { Revision: { } revision, Pickup: { } pickup })
        {
            await notifier.ChangedAsync(access.BusinessId, revision, []);
            watch.Schedule(access.BusinessId, pickup.ExpiresAt);
            calls.Ring(access.BusinessId, pickup.Id, pickup.ExpiresAt);
        }

        return (placed.Pickup?.PublicToken, placed.Rejection);
    }

    /// <returns>Nulo si se canceló, o el motivo por el que ya no se puede.</returns>
    public async Task<Rejection?> CancelAsync(CancellationToken cancellationToken)
    {
        var (revision, rejection) = await db.InTransactionAsync(
            async token =>
            {
                var business = await BusinessRow.LockAsync(db, access.BusinessId, token);
                if (await db.Set<PickupRequest>().SingleOrDefaultAsync(entity => entity.Id == access.OrderId, token) is not { } pickup)
                {
                    return ((long?)null, (Rejection?)Rejections.PickupNotFound);
                }

                if (pickup.Cancel(clock.GetUtcNow()) is { } problem)
                {
                    return (null, problem);
                }

                business.Revision++;
                await db.SaveChangesAsync(token);
                await BusinessRow.SaveRevisionAsync(db, business, token);
                return (business.Revision, null);
            },
            cancellationToken);
        if (revision is { } changed)
        {
            await notifier.ChangedAsync(access.BusinessId, changed, []);
            pages.Changed(access.BusinessId, [access.OrderId]);
            calls.Hush(access.BusinessId, [access.OrderId]);
        }

        return rejection;
    }

    private async Task<Placed> ApplyAsync(PlacePickupRequest request, Customer customer, Visitor visitor, CancellationToken cancellationToken)
    {
        var business = await BusinessRow.LockAsync(db, access.BusinessId, cancellationToken);
        var pickups = db.Set<PickupRequest>();
        if (await pickups.SingleOrDefaultAsync(pickup => pickup.Id == request.RequestId, cancellationToken) is { } known)
        {
            // Se cortó la señal antes de recibir la respuesta, y con ella se perdió la credencial de este celular.
            known.VisitorId = visitor.Id;
            await db.SaveChangesAsync(cancellationToken);
            return new Placed(known);
        }

        if (await db.Set<CustomerBlock>().AnyAsync(
            block => block.VisitorId == visitor.Id || block.PhoneHash == customer.PhoneHash, cancellationToken))
        {
            return new Placed(Rejection: Rejections.PickupBlocked);
        }

        var now = clock.GetUtcNow();
        var front = await db.Set<Storefront>().AsNoTracking().SingleOrDefaultAsync(cancellationToken);
        var upcoming = await hours.ReadUpcomingAsync(new StoreClock(business.Timezone), cancellationToken);
        if (await PickupGate.FindProblemAsync(db, business, front, terms, now, upcoming, cancellationToken) is { } closed)
        {
            return new Placed(Rejection: closed);
        }

        if (await HasOneInProgressAsync(visitor.Id, customer.PhoneHash, cancellationToken))
        {
            return new Placed(Rejection: Rejections.PickupInProgress);
        }

        if (await pickups.CountAsync(pickup => pickup.Status == PickupStatus.Pending, cancellationToken) >= MaxWaiting)
        {
            return new Placed(Rejection: Rejections.PickupsFull);
        }

        var items = new List<NewItem>(request.Items.Count);
        foreach (var wanted in request.Items)
        {
            var (item, problem) = await CustomerMenu.ReadItemAsync(db, wanted.ProductId, wanted.OptionIds, cancellationToken);
            if (item is null)
            {
                return new Placed(Rejection: problem);
            }

            items.Add(item);
        }

        var total = items.Sum(item => item.UnitPrice);
        if (total != request.Total)
        {
            return new Placed(Rejection: Rejections.PricesChanged);
        }

        var created = new PickupRequest
        {
            Id = request.RequestId,
            SalesDayId = await db.Set<SalesDay>().Where(day => day.ClosedAt == null).Select(day => day.Id).SingleAsync(cancellationToken),
            VisitorId = visitor.Id,
            PublicToken = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(TokenBytes)),
            CustomerName = customer.Name,
            Phone = customer.Phone,
            PhoneHash = customer.PhoneHash,
            Items = items,
            Total = total,
            Status = PickupStatus.Pending,
            CreatedAt = now,
            ExpiresAt = now + PickupRequest.Patience,
        };
        db.Add(created);
        business.Revision++;
        await db.SaveChangesAsync(cancellationToken);
        await BusinessRow.SaveRevisionAsync(db, business, cancellationToken);
        return new Placed(created, business.Revision);
    }

    /// <summary>Uno por contestar o uno que falta de entregar. Al terminar ese, puede pedir otro.</summary>
    private Task<bool> HasOneInProgressAsync(Guid visitorId, string phoneHash, CancellationToken cancellationToken) =>
        db.Set<PickupRequest>().AnyAsync(
            pickup => (pickup.VisitorId == visitorId || pickup.PhoneHash == phoneHash)
                && (pickup.Status == PickupStatus.Pending
                    || (pickup.Status == PickupStatus.Accepted
                        && db.Set<CustomerOrder>().Any(order =>
                            order.Id == pickup.Id && (order.Status == OrderStatus.Open || order.Status == OrderStatus.Ready)))),
            cancellationToken);
}
