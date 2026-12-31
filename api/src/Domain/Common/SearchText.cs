using System.Globalization;
using System.Text;

namespace SnackPedidos.Domain.Common;

/// <summary>Para buscar como escribe la gente: sin acentos, en mayúsculas o en plural da lo mismo.</summary>
public static class SearchText
{
    public const int MaxLength = 80;

    public static string Key(string text) => string.Concat(
        text.Trim().Normalize(NormalizationForm.FormD).Where(letter => char.GetUnicodeCategory(letter) != UnicodeCategory.NonSpacingMark))
        .ToUpperInvariant();

    public static string[] Words(string text) =>
        [.. new string([.. Key(text).Select(letter => char.IsLetterOrDigit(letter) ? letter : ' ')]).Split(' ', StringSplitOptions.RemoveEmptyEntries).Distinct()];

    /// <summary>"elotes" encuentra "Elote en vaso" y "fres" encuentra "Fresas con crema".</summary>
    public static bool Finds(string wanted, IEnumerable<string> words)
    {
        var root = wanted.Length > 3 && wanted.EndsWith('S') ? wanted[..^1] : wanted;
        return words.Any(word => word.StartsWith(root, StringComparison.Ordinal));
    }
}
