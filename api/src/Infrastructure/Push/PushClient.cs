using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using SnackPedidos.Infrastructure.Access;

namespace SnackPedidos.Infrastructure.Push;

/// <summary>Un navegador que pidió avisos.</summary>
public sealed record PushTarget(string Endpoint, string BrowserKey, string AuthSecret);

/// <param name="Path">Página que se abre al tocarlo, dentro de la dirección de la tienda.</param>
/// <param name="Tag">Un aviso nuevo del mismo pedido sustituye al anterior.</param>
public sealed record PushMessage(string Title, string Body, string Path, string Tag);

public enum PushOutcome
{
    Sent,

    /// <summary>Vale la pena intentarlo otra vez.</summary>
    TryAgain,

    /// <summary>El cliente quitó el permiso o borró el navegador: ya no existe.</summary>
    Gone,

    /// <summary>Quien reparte los avisos no lo acepta. Repetirlo daría lo mismo.</summary>
    Refused,
}

/// <param name="Detail">Para el registro. Nunca lleva la dirección del cliente.</param>
public sealed record PushResult(PushOutcome Outcome, string? Detail = null);

/// <param name="ContactUrl">A quién escribirle si algo sale mal con los envíos. Lo exige Web Push.</param>
public sealed record PushSettings(string ContactUrl);

/// <summary>La salida a internet de los avisos. No sigue redirecciones: solo llama a quien está en la lista.</summary>
public sealed class PushTransport(HttpMessageHandler handler) : IDisposable
{
    public PushTransport()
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

/// <summary>Manda un aviso por Web Push, directo a quien los reparte en cada navegador.</summary>
public sealed class PushClient(PushTransport transport, PushSettings settings, TimeProvider clock)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public async Task<PushResult> SendAsync(
        PushTarget target, VapidKeys keys, PushMessage message, TimeSpan lifetime, CancellationToken cancellationToken)
    {
        if (!PushServices.IsKnown(target.Endpoint, out var endpoint))
        {
            return new PushResult(PushOutcome.Refused, "unknown_service");
        }

        var body = PushEncryption.Encrypt(JsonSerializer.SerializeToUtf8Bytes(message, Json), target.BrowserKey, target.AuthSecret);
        using var request = new HttpRequestMessage(HttpMethod.Post, endpoint) { Content = new ByteArrayContent(body) };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        request.Content.Headers.ContentEncoding.Add("aes128gcm");
        request.Headers.TryAddWithoutValidation("Authorization", PushSignature.Create(keys, endpoint, settings.ContactUrl, clock.GetUtcNow()));
        request.Headers.TryAddWithoutValidation("TTL", ((int)Math.Max(0, lifetime.TotalSeconds)).ToString(CultureInfo.InvariantCulture));
        request.Headers.TryAddWithoutValidation("Urgency", "high");
        request.Headers.TryAddWithoutValidation("Topic", message.Tag);

        try
        {
            using var response = await transport.Client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            var status = $"http_{(int)response.StatusCode}";
            return response.StatusCode switch
            {
                >= HttpStatusCode.OK and < HttpStatusCode.MultipleChoices => new PushResult(PushOutcome.Sent),
                HttpStatusCode.NotFound or HttpStatusCode.Gone => new PushResult(PushOutcome.Gone, status),
                HttpStatusCode.TooManyRequests or HttpStatusCode.RequestTimeout or >= HttpStatusCode.InternalServerError =>
                    new PushResult(PushOutcome.TryAgain, status),
                _ => new PushResult(PushOutcome.Refused, status),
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
}
