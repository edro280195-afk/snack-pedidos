using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using SnackPedidos.Infrastructure.Access;

namespace SnackPedidos.Infrastructure.Push;

/// <summary>
/// Firma un envío con las llaves del negocio (VAPID, RFC 8292). Quien reparte los avisos solo acepta la firma de la
/// tienda a la que el cliente le dio permiso.
/// </summary>
public static class PushSignature
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromHours(12);
    private static readonly string Header = Base64Url.EncodeToString("""{"typ":"JWT","alg":"ES256"}"""u8);

    /// <returns>El valor del encabezado Authorization.</returns>
    public static string Create(VapidKeys keys, Uri endpoint, string contactUrl, DateTimeOffset now)
    {
        var claims = JsonSerializer.SerializeToUtf8Bytes(new Dictionary<string, object>
        {
            ["aud"] = endpoint.GetLeftPart(UriPartial.Authority),
            ["exp"] = (now + Lifetime).ToUnixTimeSeconds(),
            ["sub"] = contactUrl,
        });
        var content = $"{Header}.{Base64Url.EncodeToString(claims)}";
        using var key = Import(keys);
        var signature = key.SignData(
            Encoding.ASCII.GetBytes(content), HashAlgorithmName.SHA256, DSASignatureFormat.IeeeP1363FixedFieldConcatenation);
        return $"vapid t={content}.{Base64Url.EncodeToString(signature)}, k={keys.PublicKey}";
    }

    private static ECDsa Import(VapidKeys keys)
    {
        var point = Base64Url.DecodeFromChars(keys.PublicKey);
        return ECDsa.Create(new ECParameters
        {
            Curve = ECCurve.NamedCurves.nistP256,
            Q = new ECPoint { X = point[1..33], Y = point[33..] },
            D = Base64Url.DecodeFromChars(keys.PrivateKey),
        });
    }
}
