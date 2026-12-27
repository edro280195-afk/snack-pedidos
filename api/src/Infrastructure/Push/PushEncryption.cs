using System.Buffers.Binary;
using System.Buffers.Text;
using System.Security.Cryptography;

namespace SnackPedidos.Infrastructure.Push;

/// <summary>
/// Cifra un aviso para que solo lo abra el navegador que lo pidió (RFC 8291). Google, Apple o Mozilla lo reparten sin
/// poder leerlo.
/// </summary>
public static class PushEncryption
{
    private const int PointLength = 65;
    private const int AuthLength = 16;
    private const int SaltLength = 16;
    private const int TagLength = 16;
    private const int RecordSize = 4096;

    /// <summary>Lo más largo que cabe en un solo bloque.</summary>
    public const int MaxLength = RecordSize - TagLength - 1;

    /// <summary>Revisa que las llaves que mandó un navegador sirvan, antes de guardarlas.</summary>
    public static bool AreKeysValid(string? browserKey, string? authSecret)
    {
        if (!TryDecode(browserKey, PointLength, out var point) || !TryDecode(authSecret, AuthLength, out _))
        {
            return false;
        }

        try
        {
            using var key = ImportPoint(point);
            return true;
        }
        catch (Exception exception) when (exception is CryptographicException or PlatformNotSupportedException)
        {
            return false;
        }
    }

    public static byte[] Encrypt(ReadOnlySpan<byte> message, string browserKey, string authSecret)
    {
        using var sender = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        return Encrypt(message, browserKey, authSecret, sender, RandomNumberGenerator.GetBytes(SaltLength));
    }

    /// <param name="sender">Llave de un solo uso.</param>
    /// <param name="salt">Al azar en cada aviso.</param>
    public static byte[] Encrypt(
        ReadOnlySpan<byte> message, string browserKey, string authSecret, ECDiffieHellman sender, ReadOnlySpan<byte> salt)
    {
        if (message.Length > MaxLength)
        {
            throw new ArgumentException("El aviso es demasiado largo.", nameof(message));
        }

        if (!TryDecode(browserKey, PointLength, out var browserPoint) || !TryDecode(authSecret, AuthLength, out var auth))
        {
            throw new CryptographicException("Las llaves del navegador no son válidas.");
        }

        using var browser = ImportPoint(browserPoint);
        var senderPoint = ExportPoint(sender);
        var shared = sender.DeriveRawSecretAgreement(browser.PublicKey);
        var material = HKDF.DeriveKey(
            HashAlgorithmName.SHA256, shared, 32, auth, [.. "WebPush: info\0"u8, .. browserPoint, .. senderPoint]);
        var saltBytes = salt.ToArray();
        var key = HKDF.DeriveKey(HashAlgorithmName.SHA256, material, 16, saltBytes, "Content-Encoding: aes128gcm\0"u8.ToArray());
        var nonce = HKDF.DeriveKey(HashAlgorithmName.SHA256, material, 12, saltBytes, "Content-Encoding: nonce\0"u8.ToArray());

        // Un solo bloque: sal, tamaño de bloque, llave de quien manda y el texto con su marca de final.
        byte[] plain = [.. message, 0x02];
        const int headerLength = SaltLength + 4 + 1 + PointLength;
        var body = new byte[headerLength + plain.Length + TagLength];
        saltBytes.CopyTo(body, 0);
        BinaryPrimitives.WriteInt32BigEndian(body.AsSpan(SaltLength), RecordSize);
        body[SaltLength + 4] = PointLength;
        senderPoint.CopyTo(body, SaltLength + 5);

        using var cipher = new AesGcm(key, TagLength);
        cipher.Encrypt(nonce, plain, body.AsSpan(headerLength, plain.Length), body.AsSpan(headerLength + plain.Length));
        return body;
    }

    private static bool TryDecode(string? text, int length, out byte[] bytes)
    {
        // Algunos navegadores mandan el relleno "=" y otros no.
        var trimmed = text?.TrimEnd('=');
        bytes = trimmed is { Length: > 0 and < 128 } && Base64Url.IsValid(trimmed) ? Base64Url.DecodeFromChars(trimmed) : [];
        return bytes.Length == length;
    }

    private static ECDiffieHellman ImportPoint(byte[] point) =>
        point[0] != 0x04
            ? throw new CryptographicException("La llave del navegador no es un punto completo.")
            : ECDiffieHellman.Create(new ECParameters
            {
                Curve = ECCurve.NamedCurves.nistP256,
                Q = new ECPoint { X = point[1..33], Y = point[33..] },
            });

    private static byte[] ExportPoint(ECDiffieHellman key)
    {
        var point = key.ExportParameters(includePrivateParameters: false).Q;
        return [0x04, .. point.X!, .. point.Y!];
    }
}
