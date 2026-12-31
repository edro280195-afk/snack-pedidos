namespace SnackPedidos.Domain.Common;

/// <summary>
/// Los antojos con los que se filtran las tiendas. Cada negocio nombra su menú como quiere, así que se reconocen por
/// las palabras que usa la gente y no por sus categorías.
/// </summary>
public static class Cravings
{
    /// <summary>En el orden en que se enseñan.</summary>
    private static readonly (string Key, string[] Words)[] Known =
    [
        ("elotes", ["ELOTE", "ELOTITO", "ESQUITE", "TOSTIELOTE", "CHASCA"]),
        ("papas", ["PAPA", "PAPITA", "TOSTITO", "DORITO", "TAKI", "CHURRITO", "CHICHARRON", "DURITO", "FRITURA"]),
        ("nachos", ["NACHO"]),
        ("maruchan", ["MARUCHAN", "RAMEN", "SOPA"]),
        ("fresas", ["FRESA", "CREPA", "WAFFLE", "POSTRE", "PASTEL", "CHURRO", "BANDERILLA"]),
        ("fruta", ["FRUTA", "MANGO", "PIÑA", "SANDIA", "MELON", "PEPINO", "JICAMA", "PICOSITO"]),
        ("raspados", ["RASPADO", "CHAMOYADA", "MANGONADA", "YUKI", "NIEVE", "HELADO", "PALETA"]),
        ("bebidas", ["BEBIDA", "AGUA", "LIMONADA", "HORCHATA", "JAMAICA", "REFRESCO", "SODA", "JUGO", "LICUADO", "FRAPPE", "MALTEADA", "CAFE"]),
    ];

    private static readonly Dictionary<string, string> ByWord = Known
        .SelectMany(craving => craving.Words.Select(word => (Word: SearchText.Key(word), craving.Key)))
        .SelectMany(entry => new[] { entry.Word, $"{entry.Word}S", $"{entry.Word}ES" }.Select(word => (word, entry.Key)))
        .ToDictionary(entry => entry.word, entry => entry.Key);

    /// <summary>Los que vende una tienda, según cómo se llaman sus productos y categorías.</summary>
    public static IReadOnlySet<string> In(IEnumerable<string> names) =>
        names.SelectMany(SearchText.Words).Select(word => ByWord.GetValueOrDefault(word)).OfType<string>().ToHashSet();

    public static IEnumerable<string> InOrder(IEnumerable<string> cravings) =>
        Known.Select(craving => craving.Key).Intersect(cravings);
}
