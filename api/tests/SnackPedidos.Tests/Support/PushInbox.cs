using System.Buffers.Binary;
using System.Buffers.Text;
using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using SnackPedidos.Api.Customers;
using SnackPedidos.Infrastructure.Push;

namespace SnackPedidos.Tests.Support;

/// <summary>
/// Hace de Google o Apple y del navegador a la vez: revisa la firma contra la llave con la que se pidió el permiso y
/// abre el aviso con las llaves del navegador. Un aviso mal cifrado o firmado por otra tienda no se entrega.
/// </summary>
public sealed class PushInbox : HttpMessageHandler
{
    private readonly ConcurrentDictionary<string, TestPush> _browsers = new();

    public TestPush NewBrowser()
    {
        var browser = new TestPush($"https://fcm.googleapis.com/fcm/send/{Guid.NewGuid():N}");
        _browsers[browser.Request.Endpoint] = browser;
        return browser;
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (!_browsers.TryGetValue(request.RequestUri!.ToString(), out var browser))
        {
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        }

        browser.CountAttempt();
        if (browser.Failures.TryDequeue(out var failure))
        {
            return new HttpResponseMessage(failure);
        }

        if (!IsSignedBy(request.Headers.GetValues("Authorization").Single(), browser.ServerKey, "https://fcm.googleapis.com"))
        {
            return new HttpResponseMessage(HttpStatusCode.Forbidden);
        }

        Assert.Equal("aes128gcm", Assert.Single(request.Content!.Headers.ContentEncoding));
        Assert.Equal("high", request.Headers.GetValues("Urgency").Single());
        Assert.InRange(request.Headers.GetValues("Topic").Single().Length, 1, 32);
        var message = JsonSerializer.Deserialize<PushMessage>(
            browser.Open(await request.Content.ReadAsByteArrayAsync(cancellationToken)), ApiHost.Json)!;
        browser.Received.Enqueue(new ReceivedPush(
            message, int.Parse(request.Headers.GetValues("TTL").Single(), CultureInfo.InvariantCulture), DateTimeOffset.UtcNow));
        return new HttpResponseMessage(HttpStatusCode.Created);
    }

    private static bool IsSignedBy(string authorization, string? serverKey, string audience)
    {
        var parts = authorization["vapid ".Length..].Split(", ").ToDictionary(part => part[..1], part => part[2..]);
        var token = parts["t"].Split('.');
        if (parts["k"] != serverKey)
        {
            return false;
        }

        var point = Base64Url.DecodeFromChars(serverKey);
        using var key = ECDsa.Create(new ECParameters
        {
            Curve = ECCurve.NamedCurves.nistP256,
            Q = new ECPoint { X = point[1..33], Y = point[33..] },
        });
        var claims = JsonDocument.Parse(Base64Url.DecodeFromChars(token[1])).RootElement;
        var expires = DateTimeOffset.FromUnixTimeSeconds(claims.GetProperty("exp").GetInt64());
        return claims.GetProperty("aud").GetString() == audience
            && claims.GetProperty("sub").GetString()!.StartsWith("https://", StringComparison.Ordinal)
            && expires > DateTimeOffset.UtcNow
            && key.VerifyData(
                Encoding.ASCII.GetBytes($"{token[0]}.{token[1]}"), Base64Url.DecodeFromChars(token[2]),
                HashAlgorithmName.SHA256, DSASignatureFormat.IeeeP1363FixedFieldConcatenation);
    }
}

public sealed record ReceivedPush(PushMessage Message, int Ttl, DateTimeOffset At);

/// <summary>El permiso de avisos de un navegador, con sus llaves privadas.</summary>
public sealed class TestPush
{
    private readonly ECDiffieHellman _key = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
    private readonly byte[] _auth = RandomNumberGenerator.GetBytes(16);
    private int _attempts;

    public TestPush(string endpoint) =>
        Request = new SubscribeRequest(endpoint, new SubscriptionKeys(Base64Url.EncodeToString(Point), Base64Url.EncodeToString(_auth)));

    public SubscribeRequest Request { get; }

    /// <summary>La llave de la tienda a la que se le dio permiso.</summary>
    public string? ServerKey { get; set; }

    /// <summary>Respuestas de error que dará antes de aceptar un aviso.</summary>
    public ConcurrentQueue<HttpStatusCode> Failures { get; } = new();

    public ConcurrentQueue<ReceivedPush> Received { get; } = new();

    public int Attempts => _attempts;

    private byte[] Point
    {
        get
        {
            var point = _key.ExportParameters(false).Q;
            return [4, .. point.X!, .. point.Y!];
        }
    }

    public void CountAttempt() => Interlocked.Increment(ref _attempts);

    /// <summary>Lo mismo que hace el navegador, escrito aparte del código que cifra.</summary>
    public string Open(byte[] body)
    {
        var salt = body[..16];
        Assert.Equal(4096u, BinaryPrimitives.ReadUInt32BigEndian(body.AsSpan(16)));
        var senderPoint = body[21..(21 + body[20])];
        using var sender = ECDiffieHellman.Create(new ECParameters
        {
            Curve = ECCurve.NamedCurves.nistP256,
            Q = new ECPoint { X = senderPoint[1..33], Y = senderPoint[33..] },
        });
        var prk = HMACSHA256.HashData(_auth, _key.DeriveRawSecretAgreement(sender.PublicKey));
        var ikm = HMACSHA256.HashData(prk, (byte[])[.. "WebPush: info\0"u8, .. Point, .. senderPoint, 1]);
        var content = HMACSHA256.HashData(salt, ikm);
        var key = HMACSHA256.HashData(content, (byte[])[.. "Content-Encoding: aes128gcm\0"u8, 1])[..16];
        var nonce = HMACSHA256.HashData(content, (byte[])[.. "Content-Encoding: nonce\0"u8, 1])[..12];
        var sealedText = body[(21 + body[20])..];
        var plain = new byte[sealedText.Length - 16];
        using var cipher = new AesGcm(key, 16);
        cipher.Decrypt(nonce, sealedText.AsSpan(0, plain.Length), sealedText.AsSpan(plain.Length), plain);
        Assert.Equal(2, plain[^1]);
        return Encoding.UTF8.GetString(plain, 0, plain.Length - 1);
    }
}
