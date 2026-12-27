using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Devices;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Access;

/// <summary>La tableta con la app instalada lleva sus credenciales en encabezados, nunca en cookies.</summary>
public sealed class InstalledAppTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Se_vincula_entra_con_pin_y_sale_sin_usar_cookies()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var cashier = await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier);
        using var tablet = await LinkAsync(shop);

        var linked = await ApiHost.MeAsync(tablet);
        Assert.Null(linked.Person);
        Assert.Equal((DeviceRole.Counter, "A"), (linked.Device!.Role, linked.Device.Letter));

        using (var response = await ApiHost.EnterPinAsync(tablet, cashier))
        {
            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
            Assert.False(response.Headers.Contains("Set-Cookie"));
            Assert.Contains("X-Session-Token", string.Join(',', response.Headers.GetValues("Access-Control-Expose-Headers")));
        }

        Assert.Equal(cashier, (await ApiHost.MeAsync(tablet)).Person!.Id);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, tablet.PostAsync("/api/auth/logout", null, Token));
        var after = await ApiHost.MeAsync(tablet);
        Assert.Null(after.Person);
        Assert.NotNull(after.Device);
    }

    [Fact]
    public async Task Las_cookies_de_un_navegador_no_sirven_desde_la_direccion_de_la_app()
    {
        var shop = await api.CreateShopAsync();
        var cookies = new CookieContainer();
        using var tablet = await api.LinkTabletAsync(shop, DeviceRole.Counter, cookies);
        Assert.NotNull((await ApiHost.MeAsync(tablet)).Device);

        using var page = api.OpenBrowser(cookies);
        page.DefaultRequestHeaders.Remove("Origin");
        page.DefaultRequestHeaders.Add("Origin", InstalledApp.Origin);
        Assert.Null((await ApiHost.MeAsync(page)).Device);
    }

    [Fact]
    public async Task Los_encabezados_no_sirven_desde_un_navegador()
    {
        var shop = await api.CreateShopAsync();
        using var tablet = await LinkAsync(shop);
        tablet.DefaultRequestHeaders.Remove("Origin");
        tablet.DefaultRequestHeaders.Add("Origin", ApiHost.AppOrigin);
        Assert.Null((await ApiHost.MeAsync(tablet)).Device);
    }

    [Fact]
    public async Task La_conexion_en_vivo_se_abre_con_un_pase_que_dura_un_minuto()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        using var tablet = await LinkAsync(shop);
        var pass = await ApiHost.ReadAsync<LivePass>(tablet.PostAsync("/api/device/live-pass", null, Token));

        await using (var connection = Connect(pass.Token))
        {
            var changed = new TaskCompletionSource<ChangedMessage>(TaskCreationOptions.RunContinuationsAsynchronously);
            connection.On<ChangedMessage>(DeviceHub.ChangedEvent, changed.SetResult);
            await connection.StartAsync(Token);
            await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier);
            Assert.True((await changed.Task.WaitAsync(TimeSpan.FromSeconds(10), Token)).Revision > 0);
        }

        // El pase no abre nada más, y tampoco sirve inventado, vencido ni de un equipo que ya se desvinculó.
        using var thief = api.OpenInstalledApp();
        thief.DefaultRequestHeaders.Add("X-Device-Token", pass.Token);
        Assert.Null((await ApiHost.MeAsync(thief)).Device);
        await RejectAsync("inventado");

        var credentials = api.PlatformService<CredentialService>();
        var device = (await ApiHost.MeAsync(tablet)).Device!;
        await RejectAsync(credentials.IssueLivePass(shop.BusinessId, device.Id, api.Clock.GetUtcNow()));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.DeleteAsync($"/api/admin/devices/{device.Id}", Token));
        await RejectAsync(credentials.IssueLivePass(shop.BusinessId, device.Id, api.Clock.GetUtcNow().AddMinutes(1)));
    }

    private async Task RejectAsync(string pass)
    {
        await using var connection = Connect(pass);
        var problem = await Assert.ThrowsAsync<HttpRequestException>(() => connection.StartAsync(Token));
        Assert.Equal(HttpStatusCode.Unauthorized, problem.StatusCode);
    }

    private async Task<HttpClient> LinkAsync(TestShop shop)
    {
        var tablet = await api.SignInAsync(shop.Owner, shop.Password, api.OpenInstalledApp());
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, tablet.PostAsJsonAsync("/api/device/link", new LinkDeviceRequest(DeviceRole.Counter), ApiHost.Json, Token));
        return tablet;
    }

    private HubConnection Connect(string pass) =>
        new HubConnectionBuilder()
            .WithUrl(new Uri(ApiHost.Address, DeviceHub.Path), options =>
            {
                options.Transports = HttpTransportType.WebSockets;
                options.Headers["Origin"] = InstalledApp.Origin;
                options.AccessTokenProvider = () => Task.FromResult<string?>(pass);
                options.HttpMessageHandlerFactory = _ => api.Server.CreateHandler();
                options.WebSocketFactory = async (context, cancellationToken) =>
                {
                    var client = api.Server.CreateWebSocketClient();
                    client.ConfigureRequest = request => request.Headers.Origin = InstalledApp.Origin;
                    // Un navegador no deja poner encabezados aquí: el pase va en la dirección.
                    return await client.ConnectAsync(new Uri($"{context.Uri}&access_token={Uri.EscapeDataString(pass)}"), cancellationToken);
                };
            })
            .Build();
}
