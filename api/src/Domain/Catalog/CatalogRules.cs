using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Domain.Catalog;

public sealed record OptionDraft(string Name, decimal PriceDelta, bool IsDefault);

/// <summary>Lo que se revisa al guardar el menú. Regresa el texto para la persona, o nulo si está bien.</summary>
public static class CatalogRules
{
    public const int MaxNameLength = 40;
    public const int MaxOptions = 30;
    public const decimal MaxPrice = 10_000;

    public static string? FindProblem(string name) => NameRules.FindProblem(name, MaxNameLength);

    public static string? FindPriceProblem(decimal price) =>
        MoneyRules.IsValid(price) && price <= MaxPrice ? null : "El precio va de $0 a $10,000.";

    /// <summary>Puede ser más que el precio: hay productos que se venden perdiendo, y la pantalla lo dice.</summary>
    public static string? FindCostProblem(decimal? cost) =>
        cost is not { } amount || (MoneyRules.IsValid(amount) && amount <= MaxPrice) ? null : "El costo va de $0 a $10,000.";

    /// <summary>
    /// "Elegir uno" siempre lleva uno ya marcado, para que cobrar no dependa de abrir la lista. "Quitar" nunca cambia
    /// el precio.
    /// </summary>
    public static string? FindProblem(OptionGroupKind kind, int maxSelect, IReadOnlyList<OptionDraft> options)
    {
        if (options.Count is 0 or > MaxOptions)
        {
            return $"Agrega de 1 a {MaxOptions} opciones.";
        }

        foreach (var option in options)
        {
            // Aquí sí vale una sola letra: hay tallas que se llaman "G".
            if (option.Name.Trim().Length is 0 or > MaxNameLength || option.Name.Any(char.IsControl))
            {
                return $"Cada opción lleva un nombre de hasta {MaxNameLength} letras.";
            }

            if (FindPriceProblem(option.PriceDelta) is { } problem)
            {
                return problem;
            }
        }

        if (options.Select(option => option.Name.Trim().ToUpperInvariant()).Distinct().Count() < options.Count)
        {
            return "Hay dos opciones con el mismo nombre.";
        }

        return kind switch
        {
            OptionGroupKind.Choice when options.Count(option => option.IsDefault) != 1 => "Marca cuál va elegida al abrir.",
            OptionGroupKind.Extra or OptionGroupKind.Remove when options.Any(option => option.IsDefault) =>
                "Solo \"Elegir uno\" lleva una opción marcada.",
            OptionGroupKind.Remove when options.Any(option => option.PriceDelta != 0) => "Quitar algo no cambia el precio.",
            OptionGroupKind.Extra when maxSelect < 1 || maxSelect > options.Count => "Revisa cuántos se pueden elegir.",
            _ => null,
        };
    }

    /// <summary>Mínimo y máximo según el tipo de grupo. Solo los extras dejan decidir el máximo.</summary>
    public static (int Min, int Max) Limits(OptionGroupKind kind, int maxSelect, int options) => kind switch
    {
        OptionGroupKind.Choice => (1, 1),
        OptionGroupKind.Extra => (0, maxSelect),
        _ => (0, options),
    };
}
