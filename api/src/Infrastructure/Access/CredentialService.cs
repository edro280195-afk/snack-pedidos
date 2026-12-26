using System.Buffers.Binary;
using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;

namespace SnackPedidos.Infrastructure.Access;

public enum CredentialKind : byte
{
    Session = 1,
    Device = 2,
    BusinessChoice = 3,
}

/// <summary>Lo que se entrega una vez (<see cref="Token"/>) y lo único que se guarda (<see cref="Hash"/>).</summary>
public sealed record IssuedSecret(string Token, string Hash);

public sealed record PresentedCredential(Guid BusinessId, string Hash);

/// <summary>
/// Crea y lee credenciales. El negocio viaja dentro y firmado: así se sabe a quién pertenece antes de
/// consultar la base, y cambiarlo invalida la credencial.
/// </summary>
public sealed class CredentialService(AccessKeys keys)
{
    private const int SecretLength = 32;
    private const int CredentialLength = 1 + 16 + SecretLength;
    private const int ChoiceLength = 1 + 16 + 8 + 1;

    public (IssuedSecret Secret, byte[] Raw) NewSecret()
    {
        var raw = RandomNumberGenerator.GetBytes(SecretLength);
        return (new IssuedSecret(Base64Url.EncodeToString(raw), Fingerprint(raw)), raw);
    }

    public IssuedSecret Issue(CredentialKind kind, Guid businessId)
    {
        var (secret, raw) = NewSecret();
        return new IssuedSecret(Compose(kind, businessId, raw), secret.Hash);
    }

    public string Compose(CredentialKind kind, Guid businessId, ReadOnlySpan<byte> secret)
    {
        Span<byte> content = stackalloc byte[CredentialLength];
        content[0] = (byte)kind;
        businessId.TryWriteBytes(content[1..17]);
        secret.CopyTo(content[17..]);
        return Sign(content);
    }

    public PresentedCredential? Read(CredentialKind kind, string? token) =>
        Open(token, CredentialLength) is { } content && content[0] == (byte)kind
            ? new PresentedCredential(new Guid(content.AsSpan(1, 16)), Fingerprint(content.AsSpan(17)))
            : null;

    /// <summary>Pase breve para quien ya dio su contraseña y todavía debe elegir negocio.</summary>
    public string IssueBusinessChoice(Guid userId, bool remember, DateTimeOffset expiresAt)
    {
        Span<byte> content = stackalloc byte[ChoiceLength];
        content[0] = (byte)CredentialKind.BusinessChoice;
        userId.TryWriteBytes(content[1..17]);
        BinaryPrimitives.WriteInt64BigEndian(content[17..25], expiresAt.ToUnixTimeSeconds());
        content[25] = remember ? (byte)1 : (byte)0;
        return Sign(content);
    }

    public (Guid UserId, bool Remember)? ReadBusinessChoice(string? token, DateTimeOffset now)
    {
        if (Open(token, ChoiceLength) is not { } content || content[0] != (byte)CredentialKind.BusinessChoice)
        {
            return null;
        }

        var expiresAt = BinaryPrimitives.ReadInt64BigEndian(content.AsSpan(17, 8));
        return expiresAt > now.ToUnixTimeSeconds() ? (new Guid(content.AsSpan(1, 16)), content[25] == 1) : null;
    }

    /// <summary>Huella de un secreto que llega como texto: enlaces de un solo uso y teles por vincular.</summary>
    public string? FingerprintOf(string? token) =>
        token is { Length: > 0 and < 100 } && Base64Url.IsValid(token) && Base64Url.DecodeFromChars(token) is { Length: SecretLength } raw
            ? Fingerprint(raw)
            : null;

    /// <summary>Huella de un código corto. La pimienta evita adivinarlo con una copia de la base.</summary>
    public string FingerprintOfCode(string code) => Fingerprint(Encoding.UTF8.GetBytes($"code:{code}"));

    private string Fingerprint(ReadOnlySpan<byte> secret) => Convert.ToHexStringLower(HMACSHA256.HashData(keys.Pepper, secret));

    private string Sign(ReadOnlySpan<byte> content) =>
        $"{Base64Url.EncodeToString(content)}.{Base64Url.EncodeToString(HMACSHA256.HashData(keys.Signing, content))}";

    private byte[]? Open(string? token, int expectedLength)
    {
        if (token is not { Length: < 256 } || token.Split('.') is not [var contentText, var signatureText]
            || !Base64Url.IsValid(contentText) || !Base64Url.IsValid(signatureText))
        {
            return null;
        }

        var content = Base64Url.DecodeFromChars(contentText);
        var signature = Base64Url.DecodeFromChars(signatureText);
        return content.Length == expectedLength
            && CryptographicOperations.FixedTimeEquals(signature, HMACSHA256.HashData(keys.Signing, content))
            ? content
            : null;
    }
}
