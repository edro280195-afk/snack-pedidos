using System.Text.Json;
using System.Text.Json.Serialization;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Infrastructure.Catalog;

/// <summary>Menú inicial de una tienda de snacks. Los precios son de ejemplo y todo se puede cambiar.</summary>
public sealed class MenuTemplate
{
    public const string SnackName = "snack";

    private static readonly JsonSerializerOptions Format = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower) },
        RespectRequiredConstructorParameters = true,
        RespectNullableAnnotations = true,
    };

    private readonly TemplateMenu _menu;

    private MenuTemplate(TemplateMenu menu) => _menu = menu;

    public static MenuTemplate Snack { get; } = Load("plantilla-snack.json");

    /// <summary>Agrega todo al contexto. Guardar le toca a quien llama, junto con lo demás que esté haciendo.</summary>
    public void AddTo(AppDbContext db)
    {
        var groups = new Dictionary<string, Guid>();
        foreach (var draft in _menu.OptionGroups)
        {
            var (min, max) = CatalogRules.Limits(draft.Kind, draft.Options.Count, draft.Options.Count);
            var group = new OptionGroup { Name = draft.Name, Kind = draft.Kind, MinSelect = min, MaxSelect = max };
            groups.Add(draft.Key, group.Id);
            db.Add(group);
            db.AddRange(draft.Options.Select((option, index) => new OptionItem
            {
                OptionGroupId = group.Id,
                Name = option.Name,
                PriceDelta = option.Price,
                IsDefault = draft.Kind == OptionGroupKind.Choice && index == 0,
                SortOrder = index,
            }));
        }

        foreach (var (draft, position) in _menu.Categories.Select((category, index) => (category, index)))
        {
            var category = new Category { Name = draft.Name, ArtKey = draft.Art, SortOrder = position };
            db.Add(category);
            foreach (var (item, index) in draft.Products.Select((product, index) => (product, index)))
            {
                var product = new Product { CategoryId = category.Id, Name = item.Name, BasePrice = item.Price, SortOrder = index };
                db.Add(product);
                db.AddRange(item.OptionGroups.Select((key, order) => new ProductOptionGroup
                {
                    ProductId = product.Id,
                    OptionGroupId = groups[key],
                    SortOrder = order,
                }));
            }
        }
    }

    private static MenuTemplate Load(string name)
    {
        using var file = typeof(MenuTemplate).Assembly.GetManifestResourceStream(name)!;
        return new MenuTemplate(JsonSerializer.Deserialize<TemplateMenu>(file, Format)!);
    }

    private sealed record TemplateMenu(IReadOnlyList<TemplateGroup> OptionGroups, IReadOnlyList<TemplateCategory> Categories);

    private sealed record TemplateGroup(string Key, string Name, OptionGroupKind Kind, IReadOnlyList<TemplateOption> Options);

    private sealed record TemplateOption(string Name, decimal Price = 0);

    private sealed record TemplateCategory(string Name, string Art, IReadOnlyList<TemplateProduct> Products);

    private sealed record TemplateProduct(string Name, decimal Price, IReadOnlyList<string> OptionGroups);
}
