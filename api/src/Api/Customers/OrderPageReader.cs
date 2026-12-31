using System.Data;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Photos;

namespace SnackPedidos.Api.Customers;

/// <summary>Arma la página de un pedido. De los demás pedidos solo lee cuántos van antes.</summary>
public sealed class OrderPageReader(AppDbContext db, CustomerAccess access, PhotoStorage photos, TimeProvider clock)
{
    /// <param name="knownMenu">Versión del menú que ya tiene el celular.</param>
    public Task<OrderPage> ReadAsync(bool notices, long? knownMenu, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            IsolationLevel.RepeatableRead,
            async token =>
            {
                var business = await db.Set<Business>().AsNoTracking().SingleAsync(token);
                var ticket = await TicketStore.FindAsync(db, access.OrderId, token);
                var pickup = ticket is null
                    ? await db.Set<PickupRequest>().AsNoTracking().SingleAsync(entity => entity.Id == access.OrderId, token)
                    : null;
                var canAddMore = business.AllowCustomerAddons && ticket is { Order.Status: OrderStatus.Open };
                return new OrderPage(
                    clock.GetUtcNow(),
                    new StoreView(
                        business.Name,
                        photos.PublicFolder(business.Id),
                        business.VapidPublicKey,
                        ticket is null or { Order.Source: ItemSource.Customer } ? await ReadPlaceAsync(token) : null),
                    ticket is null ? null : await ShowAsync(ticket, token),
                    pickup is null ? null : await ShowAsync(pickup, token),
                    notices,
                    canAddMore,
                    business.CatalogRevision,
                    canAddMore && knownMenu != business.CatalogRevision ? CatalogReader.OnlyAvailable(await CatalogReader.ReadAsync(db, token)) : null);
            },
            cancellationToken);

    /// <summary>Cuántos pedidos abiertos del mismo día llegaron antes. Con la misma hora decide el número.</summary>
    public static Task<int> CountAheadAsync(AppDbContext db, CustomerOrder order, CancellationToken cancellationToken) =>
        db.Set<CustomerOrder>().CountAsync(
            other => other.Id != order.Id
                && other.SalesDayId == order.SalesDayId
                && other.Status == OrderStatus.Open
                && (other.CreatedAt < order.CreatedAt || (other.CreatedAt == order.CreatedAt && other.Folio < order.Folio)),
            cancellationToken);

    private async Task<OrderPageView> ShowAsync(OrderTicket ticket, CancellationToken cancellationToken)
    {
        var order = ticket.Order;
        var items = ticket.Items.Where(line => line.Item.CancelledAt is null).ToList();
        var pictures = await ReadPicturesAsync(
            items.Select(line => line.Item.CategoryId), items.Select(line => line.Item.PhotoId), cancellationToken);
        return new OrderPageView(
            order.Folio,
            order.FolioLetter,
            order.Status,
            order.Status == OrderStatus.Open ? await CountAheadAsync(db, order, cancellationToken) : 0,
            order.FirstDoneAt is not null,
            order.ReadyAt,
            order.PromisedAt,
            ticket.Total,
            ticket.Balance,
            [
                .. items.Select(line => new OrderPageItem(
                    line.Item.Id,
                    line.Item.ProductName,
                    line.Item.PhotoId,
                    pictures.ColorOf(line.Item.PhotoId),
                    pictures.Art[line.Item.CategoryId],
                    line.Item.UnitPrice,
                    line.Item.RequestState,
                    line.Item.RejectReason,
                    [.. line.Options.Select(option => new OrderPageOption(option.Name, option.Kind))])),
            ]);
    }

    private async Task<PickupPageView> ShowAsync(PickupRequest pickup, CancellationToken cancellationToken)
    {
        var pictures = await ReadPicturesAsync(
            pickup.Items.Select(item => item.CategoryId), pickup.Items.Select(item => item.PhotoId), cancellationToken);
        return new PickupPageView(
            pickup.Status,
            pickup.CustomerName,
            pickup.ExpiresAt,
            pickup.RejectReason,
            pickup.Total,
            [
                .. pickup.Items.Select(item => new OrderPageItem(
                    item.Id,
                    item.ProductName,
                    item.PhotoId,
                    pictures.ColorOf(item.PhotoId),
                    pictures.Art[item.CategoryId],
                    item.UnitPrice,
                    RequestState.None,
                    null,
                    [.. item.Options.Select(option => new OrderPageOption(option.Name, option.Kind))])),
            ]);
    }

    /// <summary>Lo mismo que enseña su página, aunque la tienda se haya quitado de la lista: ya le pidieron y hay que llegar.</summary>
    private Task<StorePlace?> ReadPlaceAsync(CancellationToken cancellationToken) =>
        db.Set<Storefront>()
            .Select(front => new StorePlace(front.Address, front.City, front.State, front.Latitude, front.Longitude, front.Phone))
            .SingleOrDefaultAsync(cancellationToken);

    private async Task<Pictures> ReadPicturesAsync(IEnumerable<Guid> categories, IEnumerable<Guid?> photosUsed, CancellationToken cancellationToken)
    {
        var categoryIds = categories.Distinct().ToList();
        var photoIds = photosUsed.OfType<Guid>().Distinct().ToList();
        return new Pictures(
            await db.Set<Category>()
                .Where(category => categoryIds.Contains(category.Id))
                .ToDictionaryAsync(category => category.Id, category => category.ArtKey, cancellationToken),
            await db.Set<Photo>()
                .Where(photo => photoIds.Contains(photo.Id))
                .ToDictionaryAsync(photo => photo.Id, photo => photo.DominantColor, cancellationToken));
    }

    /// <summary>El dibujo de cada categoría y el color que se ve mientras carga cada foto.</summary>
    private sealed record Pictures(IReadOnlyDictionary<Guid, string> Art, IReadOnlyDictionary<Guid, string?> Colors)
    {
        public string? ColorOf(Guid? photoId) => photoId is { } id ? Colors.GetValueOrDefault(id) : null;
    }
}
