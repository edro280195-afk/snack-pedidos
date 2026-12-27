using SnackPedidos.Domain.Catalog;

namespace SnackPedidos.Domain.Supplies;

public sealed record ChosenOption(Guid OptionItemId, OptionGroupKind Kind);

/// <summary>Las cantidades aproximadas que anotó el negocio: qué lleva cada producto y cada opción.</summary>
public sealed class RecipeBook
{
    private static readonly IReadOnlyDictionary<Guid, decimal> Nothing = new Dictionary<Guid, decimal>();

    private readonly ILookup<Guid, RecipeLine> _products;
    private readonly ILookup<Guid, RecipeLine> _options;

    public RecipeBook(IReadOnlyCollection<RecipeLine> lines)
    {
        _products = lines.Where(line => line.ProductId is not null).ToLookup(line => line.ProductId!.Value);
        _options = lines.Where(line => line.OptionItemId is not null).ToLookup(line => line.OptionItemId!.Value);
    }

    /// <summary>
    /// Lo que usa un producto con sus opciones. Las de "Quitar" restan lo suyo: un elote sin crema no gasta crema. Vacío si
    /// nadie ha dicho cuánto lleva.
    /// </summary>
    public IReadOnlyDictionary<Guid, decimal> UsageOf(Guid productId, IEnumerable<ChosenOption> options)
    {
        var usage = new Dictionary<Guid, decimal>();
        Add(_products[productId], 1);
        foreach (var option in options)
        {
            Add(_options[option.OptionItemId], option.Kind == OptionGroupKind.Remove ? -1 : 1);
        }

        return usage.Count == 0 ? Nothing : usage.Where(line => line.Value > 0).ToDictionary();

        void Add(IEnumerable<RecipeLine> lines, int sign)
        {
            foreach (var line in lines)
            {
                usage[line.SupplyId] = usage.GetValueOrDefault(line.SupplyId) + (sign * line.Quantity);
            }
        }
    }
}
