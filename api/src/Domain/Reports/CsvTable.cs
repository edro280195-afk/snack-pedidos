using System.Globalization;
using System.Text;

namespace SnackPedidos.Domain.Reports;

/// <summary>Un archivo que Excel abre con doble clic, con acentos y sin sorpresas.</summary>
public sealed class CsvTable
{
    private readonly StringBuilder _text = new();

    public CsvTable(params string[] headers) => Add([.. headers]);

    public void Add(params object?[] values) => _text.AppendJoin(',', values.Select(Write)).Append("\r\n");

    /// <summary>Con la marca que le dice a Excel que lleva acentos.</summary>
    public byte[] ToBytes() => [.. Encoding.UTF8.Preamble, .. Encoding.UTF8.GetBytes(_text.ToString())];

    private static string Write(object? value) => value switch
    {
        null => string.Empty,
        string text => Quote(Disarm(text)),
        DateOnly date => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        DateTime moment => moment.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture),
        IFormattable number => number.ToString(null, CultureInfo.InvariantCulture),
        _ => Quote(value.ToString() ?? string.Empty),
    };

    /// <summary>Un cliente que se registre como "=1+1" no debe convertirse en una fórmula en la computadora del dueño.</summary>
    private static string Disarm(string text) => text.Length > 0 && "=+-@\t\r".Contains(text[0], StringComparison.Ordinal) ? $"'{text}" : text;

    private static string Quote(string text) =>
        text.AsSpan().ContainsAny(",\"\r\n") ? $"\"{text.Replace("\"", "\"\"", StringComparison.Ordinal)}\"" : text;
}
