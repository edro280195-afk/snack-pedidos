using System.Globalization;
using System.Text;
using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Api.Commands;

/// <summary>Revisa los textos que llegan de un equipo y redacta los del historial.</summary>
internal static class CommandText
{
    public const int MaxCustomerName = 40;

    /// <summary>Invisible, pero algunas páginas lo dejan al copiar.</summary>
    private const int ByteOrderMark = 0xFEFF;

    /// <summary>Alcanza para explicar lo que sea cuando se elige "Otro".</summary>
    public const int MaxReason = 200;

    /// <summary>
    /// Deja el texto como se lee: sin saltos, tabuladores ni medios emojis, y con un solo espacio entre palabras. Vacío es
    /// nulo. Solo regresa falso si es demasiado largo: una venta que ya ocurrió no se rechaza por cómo pegaron el nombre.
    /// La app hace lo mismo en cleanText.
    /// </summary>
    public static bool TryClean(string? text, int maxLength, out string? clean)
    {
        var letters = new StringBuilder();
        foreach (var letter in (text ?? string.Empty).EnumerateRunes())
        {
            if (Rune.IsWhiteSpace(letter) || Rune.IsControl(letter) || letter.Value == ByteOrderMark)
            {
                if (letters.Length > 0 && letters[^1] != ' ')
                {
                    letters.Append(' ');
                }
            }
            else if (letter != Rune.ReplacementChar)
            {
                letters.Append(letter.ToString());
            }
        }

        clean = letters.ToString().TrimEnd();
        if (clean.Length == 0)
        {
            clean = null;
        }

        return clean is null || clean.Length <= maxLength;
    }

    public static string Money(decimal amount) =>
        "$" + amount.ToString(amount == decimal.Truncate(amount) ? "#,0" : "#,0.00", CultureInfo.InvariantCulture);

    public static string Name(TicketItem line)
    {
        return line.Options.Count == 0 ? line.Item.ProductName : $"{line.Item.ProductName} ({OrderTicket.Describe(line.Options)})";
    }

    public static string Method(PaymentMethod method) => method switch
    {
        PaymentMethod.Cash => "en efectivo",
        PaymentMethod.Card => "con tarjeta",
        _ => "por transferencia",
    };
}
