using System.Data;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Catalog;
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
                var ticket = await TicketStore.FindAsync(db, access.OrderId, token)
                    ?? throw new InvalidOperationException("El pedido se borró mientras se leía.");
                var canAddMore = business.AllowCustomerAddons && ticket.Order.Status == OrderStatus.Open;
                return new OrderPage(
                    clock.GetUtcNow(),
                    new StoreView(business.Name, photos.PublicFolder(business.Id), business.VapidPublicKey),
                    await ShowAsync(ticket, token),
                    notices,
                    canAddMore,
                    business.CatalogRevision,
                    canAddMore && knownMenu != business.CatalogRevision ? OnlyAvailable(await CatalogReader.ReadAsync(db, token)) : null);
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
        var categoryIds = items.Select(line => line.Item.CategoryId).Distinct().ToList();
        var art = await db.Set<Category>()
            .Where(category => categoryIds.Contains(category.Id))
            .ToDictionaryAsync(category => category.Id, category => category.ArtKey, cancellationToken);
        var photoIds = items.Select(line => line.Item.PhotoId).OfType<Guid>().Distinct().ToList();
        var colors = await db.Set<Photo>()
            .Where(photo => photoIds.Contains(photo.Id))
            .ToDictionaryAsync(photo => photo.Id, photo => photo.DominantColor, cancellationToken);
        return new OrderPageView(
            order.Folio,
            order.FolioLetter,
            order.Status,
            order.Status == OrderStatus.Open ? await CountAheadAsync(db, order, cancellationToken) : 0,
            order.FirstDoneAt is not null,
            order.ReadyAt,
            ticket.Total,
            ticket.Balance,
            [
                .. items.Select(line => new OrderPageItem(
                    line.Item.Id,
                    line.Item.ProductName,
                    line.Item.PhotoId,
                    line.Item.PhotoId is { } photoId ? colors.GetValueOrDefault(photoId) : null,
                    art[line.Item.CategoryId],
                    line.Item.UnitPrice,
                    line.Item.RequestState,
                    line.Item.RejectReason,
                    [.. line.Options.Select(option => new OrderPageOption(option.Name, option.Kind))])),
            ]);
    }

    private static CatalogView OnlyAvailable(CatalogView menu)
    {
        var products = menu.Products.Where(product => product.Available).ToList();
        var categories = products.Select(product => product.CategoryId).ToHashSet();
        return menu with { Products = products, Categories = [.. menu.Categories.Where(category => categories.Contains(category.Id))] };
    }
}
