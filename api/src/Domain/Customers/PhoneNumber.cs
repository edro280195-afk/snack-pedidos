using System.Diagnostics.CodeAnalysis;

namespace SnackPedidos.Domain.Customers;

/// <summary>El teléfono de un cliente: los 10 números con los que se marca en México.</summary>
public static class PhoneNumber
{
    public const int Digits = 10;

    /// <summary>
    /// Acepta espacios, guiones y la clave del país, como los pone el celular al llenarlo solo. Rechaza lo que a simple
    /// vista no es un teléfono: ninguno empieza con 0 o 1, ni es el mismo número repetido.
    /// </summary>
    public static bool TryRead(string? text, [NotNullWhen(true)] out string? digits)
    {
        digits = null;
        if (text is not { Length: <= 30 })
        {
            return false;
        }

        var read = string.Concat(text.Where(char.IsAsciiDigit));
        if (read.Length > Digits && read.StartsWith("52", StringComparison.Ordinal))
        {
            read = read[2..];
            read = read.Length > Digits && read[0] == '1' ? read[1..] : read;
        }

        if (read.Length != Digits || read[0] is '0' or '1' || read.Distinct().Count() == 1)
        {
            return false;
        }

        digits = read;
        return true;
    }
}
