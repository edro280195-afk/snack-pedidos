namespace SnackPedidos.Infrastructure.Access;

/// <summary>Llaves del sistema. Cada una es de 32 bytes en base64.</summary>
public sealed record AccessKeys(byte[] Signing, byte[] Pepper, byte[] Encryption)
{
    public const string SigningName = "Auth:SigningKey";
    public const string PepperName = "Auth:TokenPepper";
    public const string EncryptionName = "Secrets:EncryptionKey";

    /// <summary>Agrega a <paramref name="problems"/> lo que falte, sin mostrar nunca el valor.</summary>
    public static AccessKeys? Read(Func<string, string?> configuration, ICollection<string> problems)
    {
        var signing = ReadKey(configuration, SigningName, "firma las sesiones", problems);
        var pepper = ReadKey(configuration, PepperName, "protege las huellas de credenciales", problems);
        var encryption = ReadKey(configuration, EncryptionName, "cifra las llaves de avisos", problems);
        return signing is null || pepper is null || encryption is null ? null : new AccessKeys(signing, pepper, encryption);
    }

    private static byte[]? ReadKey(Func<string, string?> configuration, string name, string purpose, ICollection<string> problems)
    {
        var variable = name.Replace(":", "__", StringComparison.Ordinal);
        var value = configuration(name);
        if (string.IsNullOrWhiteSpace(value))
        {
            problems.Add($"Falta {variable}: {purpose}.");
            return null;
        }

        var key = new byte[32];
        if (Convert.TryFromBase64String(value, key, out var written) && written == key.Length)
        {
            return key;
        }

        problems.Add($"{variable} no es válida: deben ser 32 bytes en base64.");
        return null;
    }
}
