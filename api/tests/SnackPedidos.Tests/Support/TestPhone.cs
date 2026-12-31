using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using SnackPedidos.Api.Customers;

namespace SnackPedidos.Tests.Support;

/// <summary>El celular de un cliente con la página de una tienda abierta.</summary>
/// <param name="cookies">Para que dos tiendas compartan el mismo navegador.</param>
public sealed class TestPhone(ApiHost api, string slug, CookieContainer? cookies = null) : IDisposable
{
    public HttpClient Http { get; } = api.OpenBrowser(cookies, ApiHost.CustomerOrigin);

    /// <summary>Cada tienda tiene su propio permiso en el navegador.</summary>
    public TestPush Push { get; } = api.Push.NewBrowser();

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    public string AddressOf(string publicToken, string action = "") => $"/api/public/{slug}/orders/{publicToken}{action}";

    public Task<OrderPage> OpenAsync(string publicToken) => ApiHost.ReadAsync<OrderPage>(Http.GetAsync(AddressOf(publicToken), Token));

    public async Task<OrderPageView> OpenOrderAsync(string publicToken)
    {
        var page = await OpenAsync(publicToken);
        Assert.Null(page.Pickup);
        return page.Order!;
    }

    /// <summary>Lo que mandó desde la app y la tienda no ha aceptado.</summary>
    public async Task<PickupPageView> OpenPickupAsync(string publicToken)
    {
        var page = await OpenAsync(publicToken);
        Assert.Null(page.Order);
        return page.Pickup!;
    }

    /// <summary>Con el que pide. Cada celular tiene el suyo.</summary>
    public string Number { get; set; } = $"899{Random.Shared.Next(1_000_000, 9_999_999)}";

    /// <summary>Manda un pedido desde la app.</summary>
    /// <returns>Su enlace, o el código del rechazo.</returns>
    public async Task<(string? Token, string? Code)> PlaceAsync(
        decimal total, PickupItem[] items, string? name = "Luis", Guid? requestId = null)
    {
        using var response = await Http.PostAsJsonAsync(
            $"/api/public/{slug}/pickups", new PlacePickupRequest(requestId ?? Guid.CreateVersion7(), name, Number, items, total), Token);
        var body = (await response.Content.ReadFromJsonAsync<System.Text.Json.Nodes.JsonObject>(Token))!;
        return response.IsSuccessStatusCode ? (body["token"]!.GetValue<string>(), null) : (null, body["code"]?.GetValue<string>() ?? "invalid");
    }

    /// <returns>El código del rechazo, o nulo si se canceló.</returns>
    public async Task<string?> CancelAsync(string publicToken)
    {
        using var response = await Http.PostAsync(AddressOf(publicToken, "/cancel"), null, Token);
        return response.IsSuccessStatusCode
            ? null
            : (await response.Content.ReadFromJsonAsync<System.Text.Json.Nodes.JsonObject>(Token))!["code"]!.GetValue<string>();
    }

    /// <summary>Toca "Avísame cuando esté listo" y da permiso.</summary>
    public async Task SubscribeAsync(string publicToken)
    {
        Push.ServerKey = (await OpenAsync(publicToken)).Store.PushKey;
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, Http.PostAsJsonAsync(AddressOf(publicToken, "/push"), Push.Request, Token));
    }

    /// <returns>El código del rechazo, o nulo si se pidió.</returns>
    public async Task<string?> AskForMoreAsync(string publicToken, Guid productId, Guid[]? optionIds = null, Guid? requestId = null)
    {
        using var response = await Http.PostAsJsonAsync(
            AddressOf(publicToken, "/requests"), new AddMoreRequest(requestId ?? Guid.CreateVersion7(), productId, optionIds ?? []), Token);
        return response.IsSuccessStatusCode
            ? null
            : (await response.Content.ReadFromJsonAsync<System.Text.Json.Nodes.JsonObject>(Token))!["code"]!.GetValue<string>();
    }

    public HubConnection Connect(string publicToken, string? otherSlug = null)
    {
        var address = new Uri(ApiHost.Address, $"{OrderHub.Path}?business={otherSlug ?? slug}&order={publicToken}");
        return new HubConnectionBuilder()
            .WithUrl(address, options =>
            {
                options.Transports = HttpTransportType.WebSockets;
                options.Headers["Origin"] = ApiHost.CustomerOrigin;
                options.HttpMessageHandlerFactory = _ => api.Server.CreateHandler();
                options.WebSocketFactory = async (context, cancellationToken) =>
                {
                    var client = api.Server.CreateWebSocketClient();
                    client.ConfigureRequest = request => request.Headers.Origin = ApiHost.CustomerOrigin;
                    return await client.ConnectAsync(context.Uri, cancellationToken);
                };
            })
            .Build();
    }

    public void Dispose() => Http.Dispose();
}
