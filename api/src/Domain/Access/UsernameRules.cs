using System.Text.RegularExpressions;

namespace SnackPedidos.Domain.Access;

public static partial class UsernameRules
{
    public static string Normalize(string username) => username.Trim().ToLowerInvariant();

    public static string? FindProblem(string normalized) =>
        normalized.Length is >= 3 and <= 40 && Shape().IsMatch(normalized)
            ? null
            : "Usa de 3 a 40 letras sin acento, números o puntos. Ejemplo: ana.elotesluna";

    [GeneratedRegex("^[a-z0-9]+([._-][a-z0-9]+)*$")]
    private static partial Regex Shape();
}
