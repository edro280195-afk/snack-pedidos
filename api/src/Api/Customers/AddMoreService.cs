using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Sync;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Customers;

/// <summary>
/// "¿Se te antojó algo más?" Pasa por el mismo turno, las mismas reglas y el mismo historial que un cambio del
/// mostrador, y no cuenta hasta que Cocina lo acepta.
/// </summary>
public sealed class AddMoreService(
    AppDbContext db, CustomerAccess access, DeviceNotifier notifier, OrderPageUpdates pages, TimeProvider clock)
{
    private const string EventType = "request.add";

    /// <summary>Los mostradores dan señal cada 10 segundos. Con más de esto, nadie vería la solicitud.</summary>
    private static readonly TimeSpan CounterPatience = TimeSpan.FromMinutes(1);

    /// <returns>Nulo si se pidió, o el motivo por el que no se puede.</returns>
    public async Task<Rejection?> AddAsync(AddMoreRequest request, CancellationToken cancellationToken)
    {
        var (revision, rejection) = await db.InTransactionAsync(token => ApplyAsync(request, token), cancellationToken);
        if (revision is { } changed)
        {
            await notifier.ChangedAsync(access.BusinessId, changed, [access.OrderId]);
            pages.Changed(access.BusinessId, [access.OrderId]);
        }

        return rejection;
    }

    private async Task<(long? Revision, Rejection? Rejection)> ApplyAsync(AddMoreRequest request, CancellationToken cancellationToken)
    {
        var business = await BusinessRow.LockAsync(db, access.BusinessId, cancellationToken);
        if (await db.Set<ProcessedCommand>().AnyAsync(processed => processed.CommandId == request.RequestId, cancellationToken))
        {
            return (null, null);
        }

        var now = clock.GetUtcNow();
        var lastSignal = now - CounterPatience;
        if (!await db.Set<Device>().AnyAsync(
            device => device.Role == DeviceRole.Counter && device.RevokedAt == null && device.LastSeenAt >= lastSignal, cancellationToken))
        {
            return (null, Rejections.CounterAway);
        }

        var (item, problem) = await ReadItemAsync(request, cancellationToken);
        if (item is null)
        {
            return (null, problem);
        }

        if (await TicketStore.FindAsync(db, access.OrderId, cancellationToken) is not { } ticket)
        {
            return (null, Rejections.OrderNotFound);
        }

        if (ticket.Request(item, business.AllowCustomerAddons, now) is { } rejection)
        {
            return (null, rejection);
        }

        business.Revision++;
        ticket.Order.Revision = business.Revision;
        TicketStore.Track(db, ticket);
        db.Add(new OrderEvent
        {
            OrderId = ticket.Order.Id,
            Type = EventType,
            Summary = $"El cliente pidió {CommandText.Name(ticket.Items[^1])}",
            CreatedAt = now,
        });
        db.Add(new ProcessedCommand
        {
            CommandId = request.RequestId,
            Type = EventType,
            OccurredAt = now,
            Result = JsonSerializer.Serialize(new { status = CommandStatus.Applied, business.Revision }, CommandJson.Options),
            CreatedAt = now,
        });
        await db.SaveChangesAsync(cancellationToken);
        await BusinessRow.SaveRevisionAsync(db, business, cancellationToken);
        return (business.Revision, null);
    }

    /// <summary>
    /// A diferencia del mostrador, aquí no se le cree nada al celular: el producto debe estar a la venta, las opciones
    /// deben ser suyas y el precio sale del menú.
    /// </summary>
    private async Task<(NewItem? Item, Rejection? Rejection)> ReadItemAsync(AddMoreRequest request, CancellationToken cancellationToken)
    {
        var product = await db.Set<Product>().AsNoTracking()
            .SingleOrDefaultAsync(entity => entity.Id == request.ProductId && entity.Active, cancellationToken);
        if (product is null)
        {
            return (null, Rejections.ProductNotFound);
        }

        if (!product.Available)
        {
            return (null, Rejections.ProductSoldOut);
        }

        var groups = await (
            from link in db.Set<ProductOptionGroup>()
            join optionGroup in db.Set<OptionGroup>() on link.OptionGroupId equals optionGroup.Id
            where link.ProductId == product.Id && optionGroup.Active
            orderby link.SortOrder
            select optionGroup).AsNoTracking().ToListAsync(cancellationToken);
        var groupIds = groups.Select(group => group.Id).ToList();
        var options = await db.Set<OptionItem>().AsNoTracking()
            .Where(option => groupIds.Contains(option.OptionGroupId) && option.Active)
            .ToDictionaryAsync(option => option.Id, cancellationToken);

        var chosen = request.OptionIds;
        if (chosen.Distinct().Count() != chosen.Count || !chosen.All(options.ContainsKey)
            || groups.Any(group => chosen.Count(id => options[id].OptionGroupId == group.Id) is var count
                && (count < group.MinSelect || count > group.MaxSelect)))
        {
            return (null, Rejections.OptionsInvalid);
        }

        var kinds = groups.ToDictionary(group => group.Id, group => group.Kind);
        return (
            new NewItem(
                Guid.CreateVersion7(),
                product.Id,
                product.CategoryId,
                product.Name,
                product.PhotoId,
                MenuRules.UnitPrice(product.BasePrice, chosen.Select(id => options[id].PriceDelta)),
                [.. chosen.Select(id => new NewOption(id, options[id].Name, kinds[options[id].OptionGroupId], options[id].PriceDelta))]),
            null);
    }
}
