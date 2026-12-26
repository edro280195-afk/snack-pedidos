namespace SnackPedidos.Domain.Access;

public static class NameRules
{
    public const int MinLength = 2;

    public static string? FindProblem(string name, int maxLength) =>
        name.Trim().Length >= MinLength && name.Trim().Length <= maxLength && !name.Any(char.IsControl)
            ? null
            : $"El nombre lleva de {MinLength} a {maxLength} letras.";
}
