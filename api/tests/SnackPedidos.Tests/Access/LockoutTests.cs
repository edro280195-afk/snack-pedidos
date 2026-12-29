using System.Net;
using System.Net.Http.Json;
using SnackPedidos.Api.Access;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Access;

public sealed class LockoutTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task El_mensaje_no_dice_si_el_usuario_existe_ni_si_esta_bloqueado()
    {
        var shop = await api.CreateShopAsync();
        var messages = new HashSet<string>();
        for (var attempt = 0; attempt < 7; attempt++)
        {
            messages.Add(await ReadFailureAsync(shop.Owner));
            messages.Add(await ReadFailureAsync("nadie.con.este.nombre"));
        }

        Assert.Single(messages);

        async Task<string> ReadFailureAsync(string username)
        {
            using var response = await LoginAsync(api.OpenBrowser(), username, "no es esta");
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            return await response.Content.ReadAsStringAsync(Token);
        }
    }

    [Fact]
    public async Task Cinco_fallas_bloquean_quince_minutos_aunque_luego_sea_correcta()
    {
        var shop = await api.CreateShopAsync();
        for (var attempt = 0; attempt < 5; attempt++)
        {
            await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, LoginAsync(api.OpenBrowser(), shop.Owner, "no es esta"));
        }

        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, LoginAsync(api.OpenBrowser(), shop.Owner, shop.Password));
        api.Clock.Advance(TimeSpan.FromMinutes(14));
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, LoginAsync(api.OpenBrowser(), shop.Owner, shop.Password));
        api.Clock.Advance(TimeSpan.FromMinutes(2));
        await ApiHost.ExpectAsync(HttpStatusCode.OK, LoginAsync(api.OpenBrowser(), shop.Owner, shop.Password));
    }

    [Fact]
    public async Task Acertar_reinicia_la_cuenta_de_fallas()
    {
        var shop = await api.CreateShopAsync();
        for (var round = 0; round < 2; round++)
        {
            for (var attempt = 0; attempt < 4; attempt++)
            {
                await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, LoginAsync(api.OpenBrowser(), shop.Owner, "no es esta"));
            }

            await ApiHost.ExpectAsync(HttpStatusCode.OK, LoginAsync(api.OpenBrowser(), shop.Owner, shop.Password));
        }
    }

    [Fact]
    public async Task Muchos_intentos_a_la_vez_tambien_bloquean()
    {
        var shop = await api.CreateShopAsync();
        await Task.WhenAll(Enumerable.Range(0, 12).Select(async _ =>
            await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, LoginAsync(api.OpenBrowser(), shop.Owner, "no es esta"))));

        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, LoginAsync(api.OpenBrowser(), shop.Owner, shop.Password));
    }

    [Fact]
    public async Task Muchos_equipos_pueden_entrar_a_la_vez_con_el_mismo_usuario()
    {
        var shop = await api.CreateShopAsync();
        await Task.WhenAll(Enumerable.Range(0, 12).Select(async _ =>
            await ApiHost.ExpectAsync(HttpStatusCode.OK, LoginAsync(api.OpenBrowser(), shop.Owner, shop.Password))));
    }

    [Fact]
    public async Task Una_misma_direccion_no_puede_probar_sin_freno()
    {
        using var browser = api.OpenBrowser();
        for (var attempt = 0; attempt < 20; attempt++)
        {
            await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, LoginAsync(browser, $"alguien{attempt}", "no es esta"));
        }

        await ApiHost.ExpectAsync(HttpStatusCode.TooManyRequests, LoginAsync(browser, "alguien", "no es esta"));
    }

    private static Task<HttpResponseMessage> LoginAsync(HttpClient browser, string username, string password) =>
        browser.PostAsJsonAsync("/api/auth/login", new LoginRequest(username, password), Token);
}
