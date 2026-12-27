using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Supplies;

/// <summary>Cuánto hay de cada insumo en uso y cuánto de eso ya lo necesitan los pedidos que faltan de preparar.</summary>
internal sealed class StockSnapshot
{
    private readonly Dictionary<Guid, decimal> _available;
    private readonly Dictionary<Guid, decimal> _reserved;

    private StockSnapshot(IReadOnlyList<Supply> supplies, RecipeBook recipes, Dictionary<Guid, decimal> reserved)
    {
        Supplies = supplies;
        Recipes = recipes;
        _reserved = reserved;
        _available = supplies.ToDictionary(supply => supply.Id, supply => supply.EstimatedStock - ReservedOf(supply.Id));
    }

    public IReadOnlyList<Supply> Supplies { get; }

    public RecipeBook Recipes { get; }

    public decimal ReservedOf(Guid supplyId) => _reserved.GetValueOrDefault(supplyId);

    public decimal AvailableOf(Guid supplyId) => _available[supplyId];

    public static async Task<StockSnapshot> ReadAsync(AppDbContext db, CancellationToken cancellationToken)
    {
        var supplies = await db.Set<Supply>().AsNoTracking()
            .Where(supply => supply.Active)
            .OrderBy(supply => supply.Name)
            .ToListAsync(cancellationToken);
        if (supplies.Count == 0)
        {
            return new StockSnapshot(supplies, new RecipeBook([]), []);
        }

        var recipes = new RecipeBook(await (
            from line in db.Set<RecipeLine>()
            join supply in db.Set<Supply>() on line.SupplyId equals supply.Id
            where supply.Active
            select line).AsNoTracking().ToListAsync(cancellationToken));

        // Los que falta preparar. Lo que pidió un cliente no aparta nada hasta que se acepta.
        var waiting =
            from item in db.Set<OrderItem>()
            join order in db.Set<CustomerOrder>() on item.OrderId equals order.Id
            where order.Status == OrderStatus.Open && item.DoneAt == null && item.CancelledAt == null
                && (item.RequestState == RequestState.None || item.RequestState == RequestState.Accepted)
            select item;
        var items = await waiting.Select(item => new { item.Id, item.ProductId }).ToListAsync(cancellationToken);
        var options = (await (
            from option in db.Set<OrderItemOption>()
            join item in waiting on option.OrderItemId equals item.Id
            select new { option.OrderItemId, option.OptionItemId, option.Kind }).ToListAsync(cancellationToken))
            .ToLookup(option => option.OrderItemId, option => new ChosenOption(option.OptionItemId, option.Kind));
        var reserved = items
            .SelectMany(item => recipes.UsageOf(item.ProductId, options[item.Id]))
            .GroupBy(line => line.Key, line => line.Value)
            .ToDictionary(group => group.Key, group => group.Sum());
        return new StockSnapshot(supplies, recipes, reserved);
    }
}
