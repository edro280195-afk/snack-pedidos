using System.Security.Cryptography;
using System.Text;

namespace SnackPedidos.Infrastructure.Access;

/// <summary>Cifra secretos de un negocio. El dato cifrado de uno no se puede abrir a nombre de otro.</summary>
public sealed class SecretBox(AccessKeys keys)
{
    private const string Version = "v1.";
    private const int NonceLength = 12;
    private const int TagLength = 16;

    public string Seal(Guid businessId, string text)
    {
        var plain = Encoding.UTF8.GetBytes(text);
        var box = new byte[NonceLength + TagLength + plain.Length];
        var nonce = box.AsSpan(0, NonceLength);
        RandomNumberGenerator.Fill(nonce);
        using var cipher = new AesGcm(keys.Encryption, TagLength);
        cipher.Encrypt(nonce, plain, box.AsSpan(NonceLength + TagLength), box.AsSpan(NonceLength, TagLength), businessId.ToByteArray());
        return Version + Convert.ToBase64String(box);
    }

    public string Open(Guid businessId, string sealedText)
    {
        if (!sealedText.StartsWith(Version, StringComparison.Ordinal))
        {
            throw new CryptographicException("El dato cifrado tiene un formato desconocido.");
        }

        var box = Convert.FromBase64String(sealedText[Version.Length..]);
        var plain = new byte[box.Length - NonceLength - TagLength];
        using var cipher = new AesGcm(keys.Encryption, TagLength);
        cipher.Decrypt(
            box.AsSpan(0, NonceLength), box.AsSpan(NonceLength + TagLength), box.AsSpan(NonceLength, TagLength), plain, businessId.ToByteArray());
        return Encoding.UTF8.GetString(plain);
    }
}
