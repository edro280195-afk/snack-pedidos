using System.Buffers.Text;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;

namespace SnackPedidos.Infrastructure.Push;

/// <summary>
/// La cuenta con la que se despiertan las tabletas (Firebase Cloud Messaging). Es opcional: sin ella todo funciona igual,
/// pero la app instalada solo avisa mientras está abierta.
/// </summary>
public sealed record TabletPushSettings(string ProjectId, string ClientEmail, string PrivateKey)
{
    public const string Name = "Firebase:ServiceAccount";

    private const string Broken = "Firebase__ServiceAccount no es válida: pega completo el archivo de la cuenta de servicio de Firebase, o déjala vacía.";

    /// <returns>Nulo si no se configuró.</returns>
    public static TabletPushSettings? Read(IConfiguration configuration, ICollection<string> problems)
    {
        if (string.IsNullOrWhiteSpace(configuration[Name]))
        {
            return null;
        }

        try
        {
            var file = JsonDocument.Parse(configuration[Name]!).RootElement;
            var settings = new TabletPushSettings(
                file.GetProperty("project_id").GetString()!, file.GetProperty("client_email").GetString()!, file.GetProperty("private_key").GetString()!);
            using var key = settings.OpenKey();
            return settings;
        }
        catch (Exception exception) when (exception is JsonException or KeyNotFoundException or InvalidOperationException or ArgumentException or CryptographicException)
        {
            // El motivo no se escribe: podría llevar un pedazo de la llave.
            problems.Add(Broken);
            return null;
        }
    }

    public RSA OpenKey()
    {
        var key = RSA.Create();
        try
        {
            key.ImportFromPem(PrivateKey);
            return key;
        }
        catch
        {
            key.Dispose();
            throw;
        }
    }

    /// <summary>Que la llave no termine en un registro.</summary>
    public override string ToString() => $"{nameof(TabletPushSettings)} {{ {nameof(ProjectId)} = {ProjectId} }}";
}

/// <summary>La salida a internet hacia Firebase. Solo llama a sus dos direcciones.</summary>
public sealed class TabletPushTransport(HttpMessageHandler handler) : IDisposable
{
    public TabletPushTransport()
        : this(new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            PooledConnectionLifetime = TimeSpan.FromMinutes(10),
        })
    {
    }

    public HttpClient Client { get; } = new(handler) { Timeout = TimeSpan.FromSeconds(10) };

    public void Dispose() => Client.Dispose();
}

/// <param name="Data">Lo lee la app instalada. Pasa por Google, así que nunca lleva nombres, teléfonos ni dinero.</param>
/// <param name="Lifetime">Después de esto ya no se entrega.</param>
/// <param name="WakesUp">Despierta a la tableta. Solo para lo que va a enseñar un aviso: si se abusa, Android deja de hacer caso.</param>
public sealed record TabletMessage(IReadOnlyDictionary<string, string> Data, TimeSpan Lifetime, bool WakesUp);

/// <summary>Le manda algo a la app instalada en una tableta, aunque esté dormida.</summary>
public sealed class TabletPushClient(TabletPushTransport transport, TabletPushSettings? settings, TimeProvider clock) : IDisposable
{
    private const string Scope = "https://www.googleapis.com/auth/firebase.messaging";
    private static readonly Uri PassAddress = new("https://oauth2.googleapis.com/token");
    private static readonly TimeSpan PassLifetime = TimeSpan.FromHours(1);

    /// <summary>Se renueva antes de que venza, para que ningún pedido espere.</summary>
    private static readonly TimeSpan PassMargin = TimeSpan.FromMinutes(5);
    private static readonly string Header = Base64Url.EncodeToString("""{"typ":"JWT","alg":"RS256"}"""u8);

    private readonly SemaphoreSlim _turn = new(1, 1);
    private (string Value, DateTimeOffset ExpiresAt)? _pass;

    public bool IsOn => settings is not null;

    public async Task<PushResult> SendAsync(string token, TabletMessage message, CancellationToken cancellationToken)
    {
        if (settings is null)
        {
            return new PushResult(PushOutcome.Refused, "not_configured");
        }

        try
        {
            if (await GetPassAsync(settings, cancellationToken) is not { } pass)
            {
                return new PushResult(PushOutcome.TryAgain, "no_pass");
            }

            var seconds = (int)Math.Max(0, message.Lifetime.TotalSeconds);
            using var request = new HttpRequestMessage(
                HttpMethod.Post, new Uri($"https://fcm.googleapis.com/v1/projects/{Uri.EscapeDataString(settings.ProjectId)}/messages:send"));
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", pass);
            request.Content = JsonContent.Create(new
            {
                message = new
                {
                    token,
                    data = message.Data,
                    android = new
                    {
                        priority = message.WakesUp ? "HIGH" : "NORMAL",
                        ttl = string.Create(CultureInfo.InvariantCulture, $"{seconds}s"),
                    },
                },
            });
            using var response = await transport.Client.SendAsync(request, cancellationToken);
            if (response.IsSuccessStatusCode)
            {
                return new PushResult(PushOutcome.Sent);
            }

            if (response.StatusCode == HttpStatusCode.Unauthorized)
            {
                _pass = null;
                return new PushResult(PushOutcome.TryAgain, "http_401");
            }

            var reason = await ReadReasonAsync(response, cancellationToken);
            var detail = $"http_{(int)response.StatusCode} {reason}".TrimEnd();
            return response.StatusCode switch
            {
                // Se desinstaló la app, se borraron sus datos o se instaló una versión de otro proyecto.
                HttpStatusCode.NotFound or HttpStatusCode.Forbidden when reason is "UNREGISTERED" or "SENDER_ID_MISMATCH" =>
                    new PushResult(PushOutcome.Gone, detail),
                HttpStatusCode.TooManyRequests or HttpStatusCode.RequestTimeout or >= HttpStatusCode.InternalServerError =>
                    new PushResult(PushOutcome.TryAgain, detail),
                _ => new PushResult(PushOutcome.Refused, detail),
            };
        }
        catch (HttpRequestException)
        {
            return new PushResult(PushOutcome.TryAgain, "network");
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return new PushResult(PushOutcome.TryAgain, "timeout");
        }
    }

    public void Dispose() => _turn.Dispose();

    /// <summary>Google da un pase de una hora a quien firme con la llave de la cuenta.</summary>
    private async Task<string?> GetPassAsync(TabletPushSettings account, CancellationToken cancellationToken)
    {
        await _turn.WaitAsync(cancellationToken);
        try
        {
            var now = clock.GetUtcNow();
            if (_pass is { } known && known.ExpiresAt > now)
            {
                return known.Value;
            }

            using var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "urn:ietf:params:oauth:grant-type:jwt-bearer",
                ["assertion"] = Sign(account, now),
            });
            using var response = await transport.Client.PostAsync(PassAddress, form, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                return null;
            }

            var answer = await response.Content.ReadFromJsonAsync<JsonElement>(cancellationToken);
            var pass = answer.GetProperty("access_token").GetString()!;
            _pass = (pass, now + TimeSpan.FromSeconds(answer.GetProperty("expires_in").GetInt32()) - PassMargin);
            return pass;
        }
        finally
        {
            _turn.Release();
        }
    }

    private static string Sign(TabletPushSettings account, DateTimeOffset now)
    {
        var claims = JsonSerializer.SerializeToUtf8Bytes(new Dictionary<string, object>
        {
            ["iss"] = account.ClientEmail,
            ["scope"] = Scope,
            ["aud"] = PassAddress.AbsoluteUri,
            ["iat"] = now.ToUnixTimeSeconds(),
            ["exp"] = (now + PassLifetime).ToUnixTimeSeconds(),
        });
        var content = $"{Header}.{Base64Url.EncodeToString(claims)}";
        using var key = account.OpenKey();
        var signature = key.SignData(Encoding.ASCII.GetBytes(content), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        return $"{content}.{Base64Url.EncodeToString(signature)}";
    }

    private static async Task<string?> ReadReasonAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        try
        {
            var error = (await response.Content.ReadFromJsonAsync<JsonElement>(cancellationToken)).GetProperty("error");
            if (error.TryGetProperty("details", out var details))
            {
                foreach (var detail in details.EnumerateArray())
                {
                    if (detail.TryGetProperty("errorCode", out var code))
                    {
                        return code.GetString();
                    }
                }
            }

            return error.TryGetProperty("status", out var status) ? status.GetString() : null;
        }
        catch (Exception exception) when (exception is JsonException or KeyNotFoundException or InvalidOperationException)
        {
            return null;
        }
    }
}
