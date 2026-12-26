using System.Net;
using System.Net.Http.Json;
using SnackPedidos.Api.Access;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Access;

public sealed class SignInTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task El_dueno_nuevo_solo_puede_cambiar_su_contrasena_temporal()
    {
        var owner = ApiHost.Unique("duena");
        var created = await api.Platform.CreateAsync(new NewBusiness("Elotes Luna", ApiHost.Unique("luna"), "America/Matamoros", owner, "Ana"), Token);
        using var browser = await api.SignInAsync(owner.ToUpperInvariant(), created.TemporaryPassword!);

        Assert.True((await ApiHost.MeAsync(browser)).Person!.MustChangePassword);
        Assert.Equal("password_change_required", await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, browser.GetAsync("/api/admin/staff", Token)));

        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, ChangeAsync(browser, created.TemporaryPassword!, "password123"));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, ChangeAsync(browser, created.TemporaryPassword!, created.TemporaryPassword!));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ChangeAsync(browser, created.TemporaryPassword!, "Mazorca-dulce-9"));

        var me = await ApiHost.MeAsync(browser);
        Assert.False(me.Person!.MustChangePassword);
        Assert.Equal("Elotes Luna", me.Business!.Name);
        Assert.Equal(Enum.GetValues<Permission>().Order(), me.Person.Permissions.Order());
        await ApiHost.ExpectAsync(HttpStatusCode.OK, browser.GetAsync("/api/admin/staff", Token));
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, LoginAsync(api.OpenBrowser(), owner, created.TemporaryPassword!));
    }

    [Fact]
    public async Task Cambiar_la_contrasena_cierra_las_demas_sesiones()
    {
        var shop = await api.CreateShopAsync();
        using var phone = await api.SignInAsync(shop);
        using var laptop = await api.SignInAsync(shop);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ChangeAsync(laptop, shop.Password, "Otra-mazorca-5"));

        Assert.NotNull((await ApiHost.MeAsync(laptop)).Person);
        Assert.Null((await ApiHost.MeAsync(phone)).Person);
        Assert.Equal("sign_in_required", await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, phone.GetAsync("/api/admin/staff", Token)));
    }

    [Fact]
    public async Task Quien_tiene_dos_negocios_elige_uno_y_no_puede_elegir_uno_ajeno()
    {
        var first = await api.CreateShopAsync("Primera");
        var foreign = await api.CreateShopAsync("Ajena");
        var second = await api.Platform.CreateAsync(new NewBusiness("Segunda", ApiHost.Unique("segunda"), "America/Matamoros", first.Owner, "Ana"), Token);
        Assert.Null(second.TemporaryPassword);

        using var browser = api.OpenBrowser();
        var login = await ApiHost.ReadAsync<LoginResponse>(LoginAsync(browser, first.Owner, first.Password));
        Assert.Equal(["Primera", "Segunda"], login.Businesses.Select(option => option.Name));
        Assert.Null((await ApiHost.MeAsync(browser)).Person);

        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, SelectAsync(browser, foreign.BusinessId));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, SelectAsync(browser, second.BusinessId));
        Assert.Equal("Segunda", (await ApiHost.MeAsync(browser)).Business!.Name);

        // El pase para elegir se gasta: para cambiar de negocio hay que volver a entrar.
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, SelectAsync(browser, first.BusinessId));
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, SelectAsync(api.OpenBrowser(), first.BusinessId));
    }

    [Fact]
    public async Task Otra_pagina_no_puede_actuar_a_nombre_de_la_persona()
    {
        var shop = await api.CreateShopAsync();
        using var browser = await api.SignInAsync(shop);
        browser.DefaultRequestHeaders.Remove("Origin");
        browser.DefaultRequestHeaders.Add("Origin", "https://otro.test");

        Assert.Equal("origin_not_allowed", await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, browser.PostAsync("/api/auth/logout", null, Token)));
        Assert.NotNull((await ApiHost.MeAsync(browser)).Person);
    }

    [Theory]
    [InlineData("{")]
    [InlineData("{}")]
    [InlineData("{\"username\":null,\"password\":null}")]
    [InlineData("[]")]
    public async Task Un_cuerpo_mal_formado_se_explica_en_espanol(string body)
    {
        using var content = new StringContent(body, System.Text.Encoding.UTF8, "application/json");
        using var response = await api.OpenBrowser().PostAsync("/api/auth/login", content, Token);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("Revisa los datos", await response.Content.ReadAsStringAsync(Token), StringComparison.Ordinal);
    }

    private static Task<HttpResponseMessage> LoginAsync(HttpClient browser, string username, string password) =>
        browser.PostAsJsonAsync("/api/auth/login", new LoginRequest(username, password), Token);

    private static Task<HttpResponseMessage> SelectAsync(HttpClient browser, Guid businessId) =>
        browser.PostAsJsonAsync("/api/auth/select-business", new SelectBusinessRequest(businessId), Token);

    private static Task<HttpResponseMessage> ChangeAsync(HttpClient browser, string current, string next) =>
        browser.PostAsJsonAsync("/api/auth/change-password", new ChangePasswordRequest(current, next), Token);
}
