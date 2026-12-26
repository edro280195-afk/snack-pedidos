using System.Globalization;
using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Api.Commands;

/// <summary>Revisa los textos que llegan de un equipo y redacta los del historial.</summary>
internal static class CommandText
{
    public const int MaxCustomerName = 40;

    /// <summary>Alcanza para explicar lo que sea cuando se elige "Otro".</summary>
    public const int MaxReason = 200;

    /// <summary>Quita espacios de sobra; vacío es nulo. Regresa falso si es demasiado largo o trae caracteres raros.</summary>
    public static bool TryClean(string? text, int maxLength, out string? clean)
    {
        clean = text?.Trim();
        if (string.IsNullOrEmpty(clean))
        {
            clean = null;
            return true;
        }

        return clean.Length <= maxLength && !clean.Any(char.IsControl) && !HasBrokenCharacter(clean);
    }

    public static string Money(decimal amount) =>
        "$" + amount.ToString(amount == decimal.Truncate(amount) ? "#,0" : "#,0.00", CultureInfo.InvariantCulture);

    public static string Name(TicketItem line)
    {
        var options = line.Options.Select(option => option.Name).ToList();
        return options.Count == 0 ? line.Item.ProductName : $"{line.Item.ProductName} ({string.Join(", ", options)})";
    }

    public static string Method(PaymentMethod method) => method switch
    {
        PaymentMethod.Cash => "en efectivo",
        PaymentMethod.Card => "con tarjeta",
        _ => "por transferencia",
    };

    /// <summary>Medio emoji cortado: PostgreSQL no lo acepta.</summary>
    private static bool HasBrokenCharacter(string text)
    {
        for (var index = 0; index < text.Length; index++)
        {
            if (char.IsHighSurrogate(text[index]) && index + 1 < text.Length && char.IsLowSurrogate(text[index + 1]))
            {
                index++;
            }
            else if (char.IsSurrogate(text[index]))
            {
                return true;
            }
        }

        return false;
    }
}
