using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Commands;

/// <summary>
/// Copia al pedido los nombres del menú. Acepta lo que ya se desactivó: la tableta pudo venderlo sin internet antes de
/// enterarse, y esa venta sí ocurrió.
/// </summary>
internal static class MenuLookup
{
    public const int MaxItems = 100;
    private const int MaxOptions = 40;

    public static async Task<(IReadOnlyList<NewItem> Items, Rejection? Rejection)> ReadItemsAsync(
        AppDbContext db, IReadOnlyList<ItemPayload> items, CancellationToken cancellationToken)
    {
        if (items.Count == 0)
        {
            return ([], Rejections.OrderEmpty);
        }

        if (items.Count > MaxItems || items.Any(item => item is null || item.ItemId == Guid.Empty)
            || items.DistinctBy(item => item.ItemId).Count() != items.Count)
        {
            return ([], Rejections.InvalidPayload);
        }

        var productIds = items.Select(item => item.ProductId).Distinct().ToList();
        var products = await db.Set<Product>().AsNoTracking()
            .Where(product => productIds.Contains(product.Id))
            .ToDictionaryAsync(product => product.Id, cancellationToken);
        if (products.Count != productIds.Count)
        {
            return ([], Rejections.ProductNotFound);
        }

        var (options, rejection) = await ReadOptionsAsync(db, items.Select(item => item.OptionIds), cancellationToken);
        if (rejection is not null)
        {
            return ([], rejection);
        }

        return (
            [
                .. items.Select(item =>
                {
                    var product = products[item.ProductId];
                    List<NewOption> chosen = [.. item.OptionIds.Select(id => options[id])];
                    var menuPrice = MenuRules.UnitPrice(product.BasePrice, chosen.Select(option => option.PriceDelta));
                    return new NewItem(
                        item.ItemId, product.Id, product.CategoryId, product.Name, product.PhotoId, item.UnitPrice, chosen,
                        menuPrice == item.UnitPrice ? null : menuPrice);
                }),
            ],
            null);
    }

    public static async Task<(IReadOnlyDictionary<Guid, NewOption> Options, Rejection? Rejection)> ReadOptionsAsync(
        AppDbContext db, IEnumerable<IReadOnlyList<Guid>> selections, CancellationToken cancellationToken)
    {
        var wanted = new HashSet<Guid>();
        foreach (var selection in selections)
        {
            if (selection.Count > MaxOptions || selection.Distinct().Count() != selection.Count)
            {
                return (new Dictionary<Guid, NewOption>(), Rejections.InvalidPayload);
            }

            wanted.UnionWith(selection);
        }

        if (wanted.Count == 0)
        {
            return (new Dictionary<Guid, NewOption>(), null);
        }

        var options = await (
            from option in db.Set<OptionItem>()
            join optionGroup in db.Set<OptionGroup>() on option.OptionGroupId equals optionGroup.Id
            where wanted.Contains(option.Id)
            select new NewOption(option.Id, option.Name, optionGroup.Kind, option.PriceDelta))
            .ToDictionaryAsync(option => option.OptionItemId, cancellationToken);
        return (options, options.Count == wanted.Count ? null : Rejections.OptionNotFound);
    }
}
