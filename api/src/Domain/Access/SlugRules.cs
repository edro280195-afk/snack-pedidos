using System.Text.RegularExpressions;

namespace SnackPedidos.Domain.Access;

/// <summary>Enlace corto del negocio.</summary>
public static partial class SlugRules
{
    private static readonly HashSet<string> Reserved = ["admin", "api", "app", "ayuda", "img", "negocio", "p", "privacidad", "www"];

    public static string? FindProblem(string slug)
    {
        if (slug.Length is < 3 or > 40 || !Shape().IsMatch(slug))
        {
            return "El enlace lleva de 3 a 40 letras minúsculas sin acento, números o guiones. Ejemplo: elotes-luna";
        }

        return Reserved.Contains(slug) ? "Ese enlace está reservado. Prueba con otro." : null;
    }

    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*$")]
    private static partial Regex Shape();
}
