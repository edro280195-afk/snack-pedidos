using System.Net;
using System.Net.Http.Json;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Devices;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Access;

public sealed class DeviceTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task El_dueno_crea_su_pin_vincula_la_tableta_y_entra_con_pin()
    {
        var shop = await api.CreateShopAsync();
        using var tablet = await api.SignInAsync(shop);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, tablet.PutAsJsonAsync("/api/auth/my-pin", new PinRequest(ApiHost.Pin), Token));
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, tablet.PostAsJsonAsync("/api/device/link", new LinkDeviceRequest(DeviceRole.Counter), ApiHost.Json, Token));

        // La sesión del dueño no se queda abierta en el mostrador.
        var linked = await ApiHost.MeAsync(tablet);
        Assert.Null(linked.Person);
        Assert.Equal(("Mostrador", DeviceRole.Counter), (linked.Device!.Name, linked.Device.Role));
        Assert.True(linked.Business!.PinEnabled);

        var person = Assert.Single(await ApiHost.ReadAsync<List<DevicePerson>>(tablet.GetAsync("/api/device/people", Token)));
        Assert.True(person.HasPin);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(tablet, person.Id));

        var me = (await ApiHost.MeAsync(tablet)).Person!;
        Assert.Equal((StaffRole.Owner, SignInMethod.Pin), (me.Role, me.SignedInWith));
        Assert.Equal("password_sign_in_required", await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, tablet.GetAsync("/api/admin/staff", Token)));
    }

    [Fact]
    public async Task Solo_hay_un_mostrador_a_la_vez()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        using var counter = await api.LinkTabletAsync(shop);
        using var second = await api.SignInAsync(shop);
        Task<HttpResponseMessage> LinkAsync(HttpClient tablet) =>
            tablet.PostAsJsonAsync("/api/device/link", new LinkDeviceRequest(DeviceRole.Counter), ApiHost.Json, Token);

        Assert.Equal("counter_already_linked", await ApiHost.ExpectAsync(HttpStatusCode.Conflict, LinkAsync(second)));

        // La misma tableta sí puede volver a vincularse, y al liberar el lugar entra la otra.
        await api.SignInAsync(shop.Owner, shop.Password, counter);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, LinkAsync(counter));
        var device = Assert.Single(await ApiHost.ReadAsync<List<DeviceListItem>>(owner.GetAsync("/api/admin/devices", Token)));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.DeleteAsync($"/api/admin/devices/{device.Id}", Token));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, LinkAsync(second));
    }

    [Fact]
    public async Task Dos_tabletas_a_la_vez_no_quedan_ambas_como_mostrador()
    {
        var shop = await api.CreateShopAsync();
        var tablets = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => api.SignInAsync(shop)));
        var answers = await Task.WhenAll(tablets.Select(tablet =>
            tablet.PostAsJsonAsync("/api/device/link", new LinkDeviceRequest(DeviceRole.Counter), ApiHost.Json, Token)));

        Assert.Single(answers, answer => answer.StatusCode == HttpStatusCode.NoContent);
        Assert.Equal(3, answers.Count(answer => answer.StatusCode == HttpStatusCode.Conflict));
    }

    [Fact]
    public async Task El_pin_solo_sirve_en_un_equipo_vinculado()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var cashier = await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier);

        Assert.Equal("device_not_linked", await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, ApiHost.EnterPinAsync(api.OpenBrowser(), cashier)));
        Assert.Equal("device_not_linked", await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, ApiHost.EnterPinAsync(owner, cashier)));
    }

    [Fact]
    public async Task Cinco_fallas_bloquean_a_esa_persona_solo_en_ese_equipo()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var caro = await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier);
        var dani = await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier, "7351", "Dani");
        using var counter = await api.LinkTabletAsync(shop);
        using var kitchen = await api.LinkTabletAsync(shop, DeviceRole.Kitchen);

        for (var attempt = 0; attempt < 5; attempt++)
        {
            Assert.Equal("wrong_pin", await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, ApiHost.EnterPinAsync(counter, caro, "9999")));
        }

        Assert.Equal("too_many_attempts", await ApiHost.ExpectAsync(HttpStatusCode.TooManyRequests, ApiHost.EnterPinAsync(counter, caro)));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(counter, dani, "7351"));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(kitchen, caro));

        api.Clock.Advance(TimeSpan.FromMinutes(16));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(counter, caro));
    }

    [Fact]
    public async Task Muchos_pin_a_la_vez_no_pasan_de_cinco()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var caro = await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier);
        using var counter = await api.LinkTabletAsync(shop);

        var statuses = await Task.WhenAll(Enumerable.Range(0, 15).Select(async _ =>
        {
            using var response = await ApiHost.EnterPinAsync(counter, caro, "9999");
            return response.StatusCode;
        }));

        Assert.Equal(5, statuses.Count(status => status == HttpStatusCode.Unauthorized));
        Assert.Equal(10, statuses.Count(status => status == HttpStatusCode.TooManyRequests));
    }

    [Fact]
    public async Task Desvincular_corta_el_equipo_y_a_quien_estaba_adentro()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var cashier = await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier);
        using var tablet = await api.LinkTabletAsync(shop);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(tablet, cashier));
        var device = Assert.Single(await DevicesAsync(owner));
        Assert.NotNull(device.LastSeenAt);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.DeleteAsync($"/api/admin/devices/{device.Id}", Token));

        var me = await ApiHost.MeAsync(tablet);
        Assert.Null(me.Device);
        Assert.Null(me.Person);
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, tablet.GetAsync("/api/device/people", Token));
        Assert.Empty(await DevicesAsync(owner));

        // La tableta queda libre para otro negocio.
        var other = await api.CreateShopAsync("Otra tienda");
        await api.SignInAsync(other.Owner, other.Password, tablet);
        Assert.Equal("Otra tienda", (await ApiHost.MeAsync(tablet)).Business!.Name);
    }

    [Fact]
    public async Task En_un_equipo_vinculado_solo_entra_gente_de_ese_negocio()
    {
        var shop = await api.CreateShopAsync();
        var other = await api.CreateShopAsync("Otra tienda");
        using var tablet = await api.LinkTabletAsync(shop);

        var code = await ApiHost.ExpectAsync(
            HttpStatusCode.Forbidden, tablet.PostAsJsonAsync("/api/auth/login", new LoginRequest(other.Owner, other.Password), Token));

        Assert.Equal("other_business", code);
        await api.SignInAsync(shop.Owner, shop.Password, tablet);
        Assert.NotNull((await ApiHost.MeAsync(tablet)).Person);
    }

    [Fact]
    public async Task Una_sesion_del_equipo_no_sirve_fuera_de_el()
    {
        var shop = await api.CreateShopAsync();
        using var tablet = await api.LinkTabletAsync(shop);
        using var login = await tablet.PostAsJsonAsync("/api/auth/login", new LoginRequest(shop.Owner, shop.Password), Token);
        var session = login.Headers.GetValues("Set-Cookie").Single(cookie => cookie.StartsWith("al_session=", StringComparison.Ordinal)).Split(';')[0];

        using var elsewhere = api.OpenBrowser();
        elsewhere.DefaultRequestHeaders.Add("Cookie", session);

        Assert.NotNull((await ApiHost.MeAsync(tablet)).Person);
        Assert.Null((await ApiHost.MeAsync(elsewhere)).Person);
    }

    [Fact]
    public async Task Un_turno_largo_no_vuelve_a_pedir_pin()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var cashier = await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier);
        using var tablet = await api.LinkTabletAsync(shop);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(tablet, cashier));

        for (var hours = 0; hours < 40; hours += 10)
        {
            api.Clock.Advance(TimeSpan.FromHours(10));
            Assert.NotNull((await ApiHost.MeAsync(tablet)).Person);
        }

        api.Clock.Advance(TimeSpan.FromHours(19));
        var me = await ApiHost.MeAsync(tablet);
        Assert.Null(me.Person);
        Assert.NotNull(me.Device);
    }

    [Fact]
    public async Task La_tableta_de_administracion_conserva_al_dueno()
    {
        var shop = await api.CreateShopAsync();
        using var tablet = await api.LinkTabletAsync(shop, DeviceRole.Admin);

        Assert.Equal(StaffRole.Owner, (await ApiHost.MeAsync(tablet)).Person!.Role);
        Assert.True(Assert.Single(await DevicesAsync(tablet)).IsThisDevice);

        // Cambiarle el uso no la duplica.
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, tablet.PostAsJsonAsync("/api/device/link", new LinkDeviceRequest(DeviceRole.Kitchen), ApiHost.Json, Token));
        using var owner = await api.SignInAsync(shop);
        Assert.Equal(["Cocina"], (await DevicesAsync(owner)).Select(device => device.Name));
    }

    [Fact]
    public async Task Cada_pantalla_muestra_solo_a_quien_puede_usarla()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier, name: "Caja");
        await ApiHost.HireWithPinAsync(owner, StaffRole.Kitchen, name: "Cocina");
        using var counter = await api.LinkTabletAsync(shop);
        using var kitchen = await api.LinkTabletAsync(shop, DeviceRole.Kitchen);

        Assert.Equal(["Ana", "Caja"], (await ApiHost.ReadAsync<List<DevicePerson>>(counter.GetAsync("/api/device/people", Token))).Select(person => person.Name));
        Assert.Equal(["Ana", "Caja", "Cocina"], (await ApiHost.ReadAsync<List<DevicePerson>>(kitchen.GetAsync("/api/device/people", Token))).Select(person => person.Name));
    }

    internal static Task<List<DeviceListItem>> DevicesAsync(HttpClient owner) =>
        ApiHost.ReadAsync<List<DeviceListItem>>(owner.GetAsync("/api/admin/devices", Token));
}
