using System.Security.Cryptography;

namespace SnackPedidos.Infrastructure.Access;

public static class TemporaryPassword
{
    // Sin letras ni números que se confundan al dictarlos: l, 1, o, 0, i.
    private const string Alphabet = "abcdefghjkmnpqrstuvwxyz23456789";

    public static string Create() =>
        $"{RandomNumberGenerator.GetString(Alphabet, 5)}-{RandomNumberGenerator.GetString(Alphabet, 5)}";
}
