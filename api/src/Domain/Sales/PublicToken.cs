using System.Diagnostics.CodeAnalysis;
using System.Text.RegularExpressions;

namespace SnackPedidos.Domain.Sales;

/// <summary>El número al azar del QR: 128 bits en base64 para direcciones. Lo crea la tableta.</summary>
public static partial class PublicToken
{
    public static bool IsValid([NotNullWhen(true)] string? token) => token is not null && Format().IsMatch(token);

    [GeneratedRegex(@"\A[A-Za-z0-9_-]{22}\z", RegexOptions.CultureInvariant)]
    private static partial Regex Format();
}
