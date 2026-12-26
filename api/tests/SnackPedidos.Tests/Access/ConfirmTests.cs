using System.Net;
using System.Net.Http.Json;
using SnackPedidos.Api.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Access;

/// <summary>Lo que la tableta pide antes de un corte, de sacar dinero o de devolverlo.</summary>
public sealed class ConfirmTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Con_su_pin_confirma_y_sigue_en_la_misma_sesion()
    {
        var (tablet, cashierId, _) = await EnterWithPinAsync();

        await ExpectAsync(tablet, HttpStatusCode.NoContent, new ConfirmRequest(ApiHost.Pin));
        await ExpectAsync(tablet, HttpStatusCode.Unauthorized, new ConfirmRequest("7351"));

        var me = await ApiHost.ReadAsync<MeResponse>(tablet.GetAsync("/api/auth/me", Token));
        Assert.Equal(cashierId, me.Person!.Id);
    }

    [Fact]
    public async Task Quien_entro_con_pin_tambien_puede_usar_su_contrasena()
    {
        var (tablet, _, password) = await EnterWithPinAsync();

        await ExpectAsync(tablet, HttpStatusCode.NoContent, new ConfirmRequest(Password: password));
        await ExpectAsync(tablet, HttpStatusCode.Unauthorized, new ConfirmRequest(Password: "no es esta"));
        await ExpectAsync(tablet, HttpStatusCode.Unauthorized, new ConfirmRequest());
    }

    [Fact]
    public async Task Cinco_fallas_bloquean_igual_que_al_entrar()
    {
        var (tablet, _, _) = await EnterWithPinAsync();
        for (var attempt = 0; attempt < 5; attempt++)
        {
            await ExpectAsync(tablet, HttpStatusCode.Unauthorized, new ConfirmRequest("7351"));
        }

        await ExpectAsync(tablet, HttpStatusCode.TooManyRequests, new ConfirmRequest(ApiHost.Pin));
    }

    [Fact]
    public async Task El_pin_no_sirve_fuera_de_una_tableta_vinculada()
    {
        var shop = await api.CreateShopAsync();
        using var browser = await api.SignInAsync(shop);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, browser.PutAsJsonAsync("/api/auth/my-pin", new PinRequest(ApiHost.Pin), Token));

        await ExpectAsync(browser, HttpStatusCode.Forbidden, new ConfirmRequest(ApiHost.Pin));
        await ExpectAsync(browser, HttpStatusCode.NoContent, new ConfirmRequest(Password: shop.Password));
    }

    [Fact]
    public async Task Sin_nadie_adentro_no_hay_a_quien_confirmar()
    {
        var shop = await api.CreateShopAsync();
        using var tablet = await api.LinkTabletAsync(shop);

        await ExpectAsync(tablet, HttpStatusCode.Unauthorized, new ConfirmRequest(ApiHost.Pin));
    }

    private static Task ExpectAsync(HttpClient client, HttpStatusCode status, ConfirmRequest request) =>
        ApiHost.ExpectAsync(status, client.PostAsJsonAsync("/api/auth/confirm", request, Token));

    private async Task<(HttpClient Tablet, Guid CashierId, string Password)> EnterWithPinAsync()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.PutAsJsonAsync("/api/auth/my-pin", new PinRequest("9274"), Token));
        var cashier = await api.HireAsync(owner, StaffRole.Cashier, ApiHost.Pin);
        var tablet = await api.LinkTabletAsync(shop);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, tablet.PostAsJsonAsync("/api/auth/pin", new PinSignInRequest(cashier.Id, ApiHost.Pin), Token));
        return (tablet, cashier.Id, cashier.Password);
    }
}
