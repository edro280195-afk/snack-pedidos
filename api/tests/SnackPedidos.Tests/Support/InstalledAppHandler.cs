using SnackPedidos.Api.Access;

namespace SnackPedidos.Tests.Support;

/// <summary>Guarda y manda las credenciales como lo hace la tableta.</summary>
internal sealed class InstalledAppHandler : DelegatingHandler
{
    private readonly Dictionary<string, string> _kept = [];

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        foreach (var (name, value) in _kept)
        {
            request.Headers.Add(name, value);
        }

        var response = await base.SendAsync(request, cancellationToken);
        foreach (var name in AccessTokens.Headers.Where(response.Headers.Contains))
        {
            var value = Assert.Single(response.Headers.GetValues(name));
            if (value == AccessTokens.Forgotten)
            {
                _kept.Remove(name);
            }
            else
            {
                _kept[name] = value;
            }
        }

        return response;
    }
}
