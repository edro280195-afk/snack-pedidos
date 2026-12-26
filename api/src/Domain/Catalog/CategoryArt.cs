namespace SnackPedidos.Domain.Catalog;

/// <summary>Dibujos disponibles. Cada uno es un archivo en web/projects/shared/public/arte.</summary>
public static class CategoryArt
{
    public static readonly IReadOnlySet<string> Keys = new HashSet<string>
    {
        "tostitos",
        "tostielote",
        "papas",
        "elote-en-vaso",
        "elote-entero",
        "maruchan",
        "nachos",
        "fresas",
        "mango",
        "agua-fresca",
        "chamoyada",
        "frappe",
    };
}
