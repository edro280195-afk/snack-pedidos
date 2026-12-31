using System.Collections.Concurrent;
using System.Net;
using System.Text;

namespace SnackPedidos.Tests.Support;

/// <summary>Hace de buscador de direcciones: contesta como Photon con lo que cada prueba le ponga.</summary>
public sealed class PlaceBook : HttpMessageHandler
{
    private readonly ConcurrentDictionary<string, string> _answers = new();

    public ConcurrentQueue<string> Asked { get; } = new();

    /// <summary>Lo que contesta cuando la pregunta trae ese texto.</summary>
    public void Answer(string when, params string[] places) =>
        _answers[when] = $$"""{"type":"FeatureCollection","features":[{{string.Join(',', places)}}]}""";

    public static string Place(double longitude, double latitude, string properties) => string.Create(
        System.Globalization.CultureInfo.InvariantCulture,
        $$$"""{"type":"Feature","geometry":{"type":"Point","coordinates":[{{{longitude}}},{{{latitude}}}]},"properties":{ {{{properties}}} }}""");

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var question = Uri.UnescapeDataString(request.RequestUri!.PathAndQuery);
        Asked.Enqueue(question);
        var known = _answers.Where(answer => question.Contains(answer.Key, StringComparison.Ordinal)).OrderByDescending(answer => answer.Key.Length).ToList();
        return Task.FromResult(question.Contains("se cayó", StringComparison.Ordinal)
            ? new HttpResponseMessage(HttpStatusCode.BadGateway)
            : new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(known is [var first, ..] ? first.Value : """{"features":[]}""", Encoding.UTF8, "application/json"),
            });
    }
}
