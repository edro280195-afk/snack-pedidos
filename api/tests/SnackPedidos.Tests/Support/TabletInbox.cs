using System.Buffers.Text;
using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Web;

namespace SnackPedidos.Tests.Support;

/// <summary>
/// Hace de Firebase: da un pase solo a quien firma con la llave de la cuenta y solo acepta mensajes con ese pase. Una
/// tableta que no conoce responde como una app desinstalada.
/// </summary>
public sealed class TabletInbox : HttpMessageHandler
{
    private const string Project = "tienda-de-prueba";
    private const string Email = "avisos@tienda-de-prueba.iam.gserviceaccount.com";
    private static readonly RSA Key = RSA.Create(2048);

    private readonly ConcurrentDictionary<string, TestAlerts> _tablets = new();
    private readonly ConcurrentDictionary<string, bool> _passes = new();

    /// <summary>El archivo que se descarga de Firebase.</summary>
    public static string Account { get; } = JsonSerializer.Serialize(new Dictionary<string, string>
    {
        ["type"] = "service_account",
        ["project_id"] = Project,
        ["client_email"] = Email,
        ["private_key"] = Key.ExportPkcs8PrivateKeyPem(),
    });

    public int PassesGiven => _passes.Count;

    public TestAlerts Install()
    {
        var alerts = new TestAlerts($"{Guid.NewGuid():N}:APA91b_{Guid.NewGuid():N}");
        _tablets[alerts.Token] = alerts;
        return alerts;
    }

    public void Uninstall(TestAlerts alerts) => _tablets.TryRemove(alerts.Token, out _);

    /// <summary>Google deja de aceptar los pases que ya dio.</summary>
    public void RevokePasses() => _passes.Clear();

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        switch (request.RequestUri!.AbsoluteUri)
        {
            case "https://oauth2.googleapis.com/token":
                var form = HttpUtility.ParseQueryString(await request.Content!.ReadAsStringAsync(cancellationToken));
                Assert.Equal("urn:ietf:params:oauth:grant-type:jwt-bearer", form["grant_type"]);
                AssertSigned(form["assertion"]!);
                var pass = Guid.NewGuid().ToString("N");
                _passes[pass] = true;
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = JsonContent.Create(new { access_token = pass, expires_in = 3599, token_type = "Bearer" }),
                };
            case $"https://fcm.googleapis.com/v1/projects/{Project}/messages:send":
                return await DeliverAsync(request, cancellationToken);
            default:
                throw new InvalidOperationException($"La API llamó a otra parte: {request.RequestUri}");
        }
    }

    private async Task<HttpResponseMessage> DeliverAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (!_passes.ContainsKey(request.Headers.Authorization!.Parameter!))
        {
            return new HttpResponseMessage(HttpStatusCode.Unauthorized);
        }

        var message = (await request.Content!.ReadFromJsonAsync<JsonElement>(cancellationToken)).GetProperty("message");
        if (!_tablets.TryGetValue(message.GetProperty("token").GetString()!, out var tablet))
        {
            return new HttpResponseMessage(HttpStatusCode.NotFound)
            {
                Content = JsonContent.Create(new
                {
                    error = new { code = 404, status = "NOT_FOUND", details = new[] { new { errorCode = "UNREGISTERED" } } },
                }),
            };
        }

        if (tablet.Failures.TryDequeue(out var failure))
        {
            return new HttpResponseMessage(failure);
        }

        var android = message.GetProperty("android");
        tablet.Received.Enqueue(new ReceivedCall(
            message.GetProperty("data").Deserialize<Dictionary<string, string>>()!,
            android.GetProperty("priority").GetString() == "HIGH",
            android.GetProperty("ttl").GetString()!,
            message.GetRawText()));
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(new { name = "projects/x/messages/1" }) };
    }

    private static void AssertSigned(string assertion)
    {
        var parts = assertion.Split('.');
        Assert.True(Key.VerifyData(
            Encoding.ASCII.GetBytes($"{parts[0]}.{parts[1]}"), Base64Url.DecodeFromChars(parts[2]), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1));
        var claims = JsonDocument.Parse(Base64Url.DecodeFromChars(parts[1])).RootElement;
        Assert.Equal(Email, claims.GetProperty("iss").GetString());
        Assert.Equal("https://oauth2.googleapis.com/token", claims.GetProperty("aud").GetString());
        Assert.Equal("https://www.googleapis.com/auth/firebase.messaging", claims.GetProperty("scope").GetString());
        Assert.Equal(3600, claims.GetProperty("exp").GetInt64() - claims.GetProperty("iat").GetInt64());
    }
}

/// <param name="Raw">El mensaje tal como pasó por Google.</param>
public sealed record ReceivedCall(IReadOnlyDictionary<string, string> Data, bool WakesUp, string Ttl, string Raw)
{
    public string Kind => Data["kind"];

    public Guid Pickup => Guid.Parse(Data["pickup"]);
}

/// <summary>La app instalada en una tableta, con sus avisos encendidos.</summary>
public sealed class TestAlerts(string token)
{
    private static CancellationToken Cancelled => TestContext.Current.CancellationToken;

    public string Token => token;

    /// <summary>Respuestas de error que dará antes de aceptar un mensaje.</summary>
    public ConcurrentQueue<HttpStatusCode> Failures { get; } = new();

    public ConcurrentQueue<ReceivedCall> Received { get; } = new();

    public async Task<ReceivedCall> WaitAsync(int count)
    {
        for (var tries = 0; tries < 100 && Received.Count < count; tries++)
        {
            await Task.Delay(50, Cancelled);
        }

        Assert.Equal(count, Received.Count);
        return Received.Last();
    }
}
