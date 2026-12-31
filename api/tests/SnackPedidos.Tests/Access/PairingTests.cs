using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Devices;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Access;

public sealed class PairingTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task La_tele_se_vincula_con_su_codigo_y_recoge_la_credencial_una_vez()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        using var tv = api.OpenBrowser();
        var pairing = await StartAsync(tv);
        Assert.Matches("^[0-9]{6}$", pairing.Code);
        Assert.False((await ApiHost.ReadAsync<PairingClaimed>(ClaimAsync(tv, pairing.Id, pairing.Secret))).Linked);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApproveAsync(owner, $"{pairing.Code[..3]} {pairing.Code[3..]}"));
        Assert.True((await ApiHost.ReadAsync<PairingClaimed>(ClaimAsync(tv, pairing.Id, pairing.Secret))).Linked);

        var me = await ApiHost.MeAsync(tv);
        Assert.Equal(("Tele", DeviceRole.Tv), (me.Device!.Name, me.Device.Role));
        Assert.Null(me.Person);
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, ClaimAsync(api.OpenBrowser(), pairing.Id, pairing.Secret));
    }

    [Fact]
    public async Task Ver_el_codigo_no_basta_para_recoger_la_credencial()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        using var tv = api.OpenBrowser();
        using var stranger = api.OpenBrowser();
        var pairing = await StartAsync(tv);
        var other = await StartAsync(stranger);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApproveAsync(owner, pairing.Code));

        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, ClaimAsync(stranger, pairing.Id, other.Secret));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, ClaimAsync(stranger, pairing.Id, pairing.Code));
        Assert.Null((await ApiHost.MeAsync(stranger)).Device);
        Assert.True((await ApiHost.ReadAsync<PairingClaimed>(ClaimAsync(tv, pairing.Id, pairing.Secret))).Linked);
    }

    [Fact]
    public async Task Un_codigo_sirve_para_un_negocio_y_vence_en_diez_minutos()
    {
        var shop = await api.CreateShopAsync();
        var other = await api.CreateShopAsync("Otra tienda");
        using var owner = await api.SignInAsync(shop);
        using var otherOwner = await api.SignInAsync(other);
        using var tv = api.OpenBrowser();
        var pairing = await StartAsync(tv);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApproveAsync(owner, pairing.Code));

        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, ApproveAsync(otherOwner, pairing.Code));
        Assert.Empty(await DeviceTests.DevicesAsync(otherOwner));

        var late = await StartAsync(tv);
        Assert.InRange(late.ExpiresAt - api.Clock.GetUtcNow(), TimeSpan.FromMinutes(9), TimeSpan.FromMinutes(10));
        await ExpireAsync(late.Id);
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, ApproveAsync(otherOwner, late.Code));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, ClaimAsync(tv, late.Id, late.Secret));
    }

    [Fact]
    public async Task Dos_negocios_no_pueden_quedarse_con_la_misma_tele()
    {
        var shops = await Task.WhenAll(api.CreateShopAsync(), api.CreateShopAsync());
        var owners = await Task.WhenAll(shops.Select(api.SignInAsync));
        var pairing = await StartAsync(api.OpenBrowser());

        var statuses = await Task.WhenAll(owners.Select(async owner =>
        {
            using var response = await ApproveAsync(owner, pairing.Code);
            return response.StatusCode;
        }));

        Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.NotFound], statuses.Order());
        Assert.Single((await Task.WhenAll(owners.Select(DeviceTests.DevicesAsync))).SelectMany(devices => devices));
    }

    [Fact]
    public async Task Un_negocio_solo_puede_probar_cinco_codigos()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var pairing = await StartAsync(api.OpenBrowser());
        var wrong = pairing.Code == "000000" ? "000001" : "000000";
        for (var attempt = 0; attempt < 5; attempt++)
        {
            await ApiHost.ExpectAsync(HttpStatusCode.NotFound, ApproveAsync(owner, wrong));
        }

        await ApiHost.ExpectAsync(HttpStatusCode.TooManyRequests, ApproveAsync(owner, pairing.Code));
    }

    /// <summary>
    /// Se vence en la base y no adelantando el reloj: todas las pruebas comparten base, y con otra hora esta tienda borraría
    /// los códigos que las demás apenas van a usar.
    /// </summary>
    private async Task ExpireAsync(Guid id)
    {
        await using var db = api.Services.GetRequiredService<BusinessDatabase>().Open(null);
        var past = api.Clock.GetUtcNow().AddMinutes(-1);
        Assert.Equal(1, await db.InTransactionAsync(
            token => db.Set<PairingRequest>().Where(pending => pending.Id == id)
                .ExecuteUpdateAsync(set => set.SetProperty(pending => pending.ExpiresAt, past), token),
            Token));
    }

    private static Task<PairingStarted> StartAsync(HttpClient tv) => ApiHost.ReadAsync<PairingStarted>(tv.PostAsync("/api/device/pairing", null, Token));

    private static Task<HttpResponseMessage> ClaimAsync(HttpClient tv, Guid id, string secret) =>
        tv.PostAsJsonAsync($"/api/device/pairing/{id}/claim", new PairingClaimRequest(secret), Token);

    private static Task<HttpResponseMessage> ApproveAsync(HttpClient owner, string code) =>
        owner.PostAsJsonAsync("/api/admin/devices/approve", new ApprovePairingRequest(code), Token);
}
