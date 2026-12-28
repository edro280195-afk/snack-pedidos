using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Access;

/// <summary>Lo que hay detrás de los comandos de administración.</summary>
public sealed class PlatformTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Cada_negocio_nace_en_practica_y_con_sus_propias_llaves_cifradas()
    {
        var shops = await Task.WhenAll(api.CreateShopAsync(), api.CreateShopAsync());
        var businesses = await Task.WhenAll(shops.Select(shop => LoadAsync(shop.BusinessId)));

        Assert.NotEqual(businesses[0].VapidPublicKey, businesses[1].VapidPublicKey);
        Assert.All(businesses, business =>
        {
            Assert.Equal(PlanStatus.Practice, business.PlanStatus);
            var privateKey = api.PlatformService<SecretBox>().Open(business.Id, business.VapidPrivateKeyEncrypted);
            Assert.DoesNotContain(privateKey, business.VapidPrivateKeyEncrypted, StringComparison.Ordinal);
        });
    }

    [Theory]
    [InlineData("api", "America/Matamoros", "reservado")]
    [InlineData("Elotes Luna", "America/Matamoros", "minúsculas")]
    [InlineData("elotes-nuevos", "Matamoros", "zona horaria")]
    public async Task Los_datos_malos_se_explican(string slug, string timezone, string expected)
    {
        var error = await Assert.ThrowsAsync<PlatformException>(
            () => api.Platform.CreateAsync(new NewBusiness("Elotes", slug, timezone, ApiHost.Unique("duena"), "Ana"), Token));

        Assert.Contains(expected, error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Un_enlace_repetido_no_deja_un_usuario_a_medias()
    {
        var shop = await api.CreateShopAsync();
        var owner = ApiHost.Unique("duena");

        var error = await Assert.ThrowsAsync<PlatformException>(
            () => api.Platform.CreateAsync(new NewBusiness("Copia", shop.Slug, "America/Matamoros", owner, "Eva"), Token));

        Assert.Contains("ocupado", error.Message, StringComparison.Ordinal);
        await using var db = api.PlatformService<BusinessDatabase>().Open(null);
        Assert.False(await db.Set<AppUser>().AnyAsync(user => user.Username == owner, Token));
    }

    [Fact]
    public async Task El_pago_cubre_el_dia_completo_en_la_hora_del_negocio()
    {
        var shop = await api.CreateShopAsync();
        await PayAsync(shop.BusinessId, new DateOnly(2031, 1, 15));

        var saved = await LoadAsync(shop.BusinessId);
        var detail = await api.Platform.ReadAsync(await api.Platform.FindAsync(shop.Slug, Token), Token);

        Assert.Equal(new DateTimeOffset(2031, 1, 16, 6, 0, 0, TimeSpan.Zero), saved.PaidUntil);
        Assert.NotNull(detail);
        Assert.Equal(new DateOnly(2031, 1, 15), detail.PaidUntil);
        Assert.Equal([shop.Owner], detail.Owners.Select(owner => owner.Username));
        Assert.Equal((1, 0), (detail.People, detail.Devices));
        await Assert.ThrowsAsync<PlatformException>(() => PayAsync(shop.BusinessId, new DateOnly(2020, 1, 1)));
        await Assert.ThrowsAsync<PlatformException>(() => api.Platform.FindAsync("no-existe", Token));
    }

    [Fact]
    public async Task El_enlace_para_restablecer_es_solo_para_un_dueno_de_ese_negocio()
    {
        var shop = await api.CreateShopAsync();
        var other = await api.CreateShopAsync();

        await Assert.ThrowsAsync<PlatformException>(() => api.Platform.CreateOwnerResetAsync(shop.BusinessId, other.Owner, BusinessService.Console, Token));
    }

    [Fact]
    public async Task Quien_administra_la_plataforma_no_entra_a_un_negocio()
    {
        var username = ApiHost.Unique("plataforma");
        var password = await api.Platform.CreatePlatformAdminAsync(username, Token);

        var code = await ApiHost.ExpectAsync(
            HttpStatusCode.Forbidden, api.OpenBrowser().PostAsJsonAsync("/api/auth/login", new LoginRequest(username, password), Token));

        Assert.Equal("no_business", code);
        await Assert.ThrowsAsync<PlatformException>(() => api.Platform.CreatePlatformAdminAsync(username, Token));
    }

    private Task PayAsync(Guid businessId, DateOnly until) =>
        api.Platform.RegisterPaymentAsync(businessId, until, 299, BusinessService.Console, Token);

    private async Task<Business> LoadAsync(Guid businessId)
    {
        await using var db = api.PlatformService<BusinessDatabase>().Open(businessId);
        return await db.Set<Business>().SingleAsync(Token);
    }
}
