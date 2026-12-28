using System.Net;
using System.Net.Http.Json;
using SnackPedidos.Api.Access;
using SnackPedidos.Infrastructure.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Access;

public sealed class SessionTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Salir_termina_la_sesion_en_el_servidor()
    {
        var shop = await api.CreateShopAsync();
        using var browser = api.OpenBrowser();
        using var login = await LoginAsync(browser, shop.Owner, shop.Password);
        var stolen = login.Headers.GetValues("Set-Cookie").Single(cookie => cookie.StartsWith("al_session=", StringComparison.Ordinal)).Split(';')[0];

        Assert.NotNull((await MeWithAsync(stolen)).Person);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, browser.PostAsync("/api/auth/logout", null, Token));

        Assert.Null((await ApiHost.MeAsync(browser)).Person);
        Assert.Null((await MeWithAsync(stolen)).Person);

        async Task<MeResponse> MeWithAsync(string cookie)
        {
            using var other = api.OpenBrowser();
            other.DefaultRequestHeaders.Add("Cookie", cookie);
            return await ApiHost.MeAsync(other);
        }
    }

    [Fact]
    public async Task Las_cookies_no_se_leen_desde_la_pagina_y_solo_viajan_cifradas()
    {
        var shop = await api.CreateShopAsync();
        using var response = await LoginAsync(api.OpenBrowser(), shop.Owner, shop.Password);

        var cookie = response.Headers.GetValues("Set-Cookie").Single(value => value.StartsWith("al_session=", StringComparison.Ordinal));

        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("secure", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=lax", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("max-age", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Equal("no-store", response.Headers.CacheControl!.ToString());
    }

    [Theory]
    [InlineData(false, 13, false)]
    [InlineData(true, 13, true)]
    [InlineData(true, 24 * 31, false)]
    public async Task La_sesion_dura_segun_si_el_equipo_es_de_confianza(bool remember, int hours, bool stillOpen)
    {
        var shop = await api.CreateShopAsync();
        using var browser = api.OpenBrowser();
        await ApiHost.ExpectAsync(
            HttpStatusCode.OK, browser.PostAsJsonAsync("/api/auth/login", new LoginRequest(shop.Owner, shop.Password, remember), Token));

        api.Clock.Advance(TimeSpan.FromHours(hours));

        Assert.Equal(stillOpen, (await ApiHost.MeAsync(browser)).Person is not null);
    }

    [Fact]
    public async Task El_enlace_del_dueno_sirve_una_vez_y_vence_en_una_hora()
    {
        var shop = await api.CreateShopAsync();
        using var open = await api.SignInAsync(shop);
        var replaced = await api.Platform.CreateOwnerResetAsync(shop.BusinessId, shop.Owner, BusinessService.Console, Token);
        var link = await api.Platform.CreateOwnerResetAsync(shop.BusinessId, shop.Owner, BusinessService.Console, Token);

        Assert.Equal("reset_expired", await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, ResetAsync(replaced, "Nueva-mazorca-3")));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, ResetAsync(link, "12345678"));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ResetAsync(link, "Nueva-mazorca-3"));
        Assert.Equal("reset_expired", await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, ResetAsync(link, "Nueva-mazorca-4")));
        Assert.Null((await ApiHost.MeAsync(open)).Person);
        await ApiHost.ExpectAsync(HttpStatusCode.OK, LoginAsync(api.OpenBrowser(), shop.Owner, "Nueva-mazorca-3"));

        var late = await api.Platform.CreateOwnerResetAsync(shop.BusinessId, shop.Owner, BusinessService.Console, Token);
        api.Clock.Advance(TimeSpan.FromMinutes(61));
        Assert.Equal("reset_expired", await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, ResetAsync(late, "Nueva-mazorca-5")));

        Task<HttpResponseMessage> ResetAsync(string token, string password) =>
            api.OpenBrowser().PostAsJsonAsync("/api/auth/reset-password", new ResetPasswordRequest(token, password), Token);
    }

    private static Task<HttpResponseMessage> LoginAsync(HttpClient browser, string username, string password) =>
        browser.PostAsJsonAsync("/api/auth/login", new LoginRequest(username, password), Token);
}
