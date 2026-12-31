using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Customers;

/// <summary>Lo que se revisa cuando quien pide es el cliente y no la tienda.</summary>
internal static class CustomerMenu
{
    /// <summary>Los mostradores dan señal cada 10 segundos. Con más de esto, nadie vería lo que pidió.</summary>
    private static readonly TimeSpan CounterPatience = TimeSpan.FromMinutes(1);

    /// <summary>La señal no se guarda cada vez: justo al abrir caja la última puede ser de unos segundos antes.</summary>
    private const double SignalMargin = 1;

    /// <summary>Hay alguien viendo el mostrador en este momento.</summary>
    public static Task<bool> IsCounterThereAsync(AppDbContext db, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var lastSignal = now - CounterPatience;
        return db.Set<Device>().AnyAsync(
            device => device.Role == DeviceRole.Counter && device.RevokedAt == null && device.LastSeenAt >= lastSignal, cancellationToken);
    }

    /// <summary>
    /// Hay alguien viendo el mostrador o se le puede despertar. Una tableta dormida cuenta si ya se usó en este día de venta y
    /// desde entonces no ha dejado a nadie sin contestar: si se quedó sin pila o sin internet, solo le pasa a un cliente.
    /// </summary>
    public static Task<bool> CanCounterAnswerAsync(AppDbContext db, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var lastSignal = now - CounterPatience;
        return db.Set<Device>().AnyAsync(
            device => device.Role == DeviceRole.Counter && device.RevokedAt == null
                && (device.LastSeenAt >= lastSignal
                    || (device.AlertToken != null
                        && db.Set<SalesDay>().Any(day => day.ClosedAt == null && day.OpenedAt <= device.LastSeenAt!.Value.AddMinutes(SignalMargin))
                        && !db.Set<PickupRequest>().Any(pickup => pickup.Status == PickupStatus.Expired && pickup.ResolvedAt > device.LastSeenAt))),
            cancellationToken);
    }

    /// <summary>
    /// A diferencia del mostrador, aquí no se le cree nada al celular: el producto debe estar a la venta, las opciones
    /// deben ser suyas y el precio sale del menú.
    /// </summary>
    public static async Task<(NewItem? Item, Rejection? Rejection)> ReadItemAsync(
        AppDbContext db, Guid productId, IReadOnlyList<Guid> chosen, CancellationToken cancellationToken)
    {
        var product = await db.Set<Product>().AsNoTracking()
            .SingleOrDefaultAsync(entity => entity.Id == productId && entity.Active, cancellationToken);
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
