using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using SnackPedidos.Api.Administration;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Customers;

/// <summary>Lo que ve quien escanea el QR.</summary>
public sealed class OrderPageTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Muestra_el_pedido_y_cuantos_van_antes_sin_datos_de_nadie()
    {
        using var store = await TestStore.CreateAsync(api);
        var (first, firstItem) = await store.SellAsync(1);
        await store.SellAsync(2);
        var (mine, myItem) = await store.SellAsync(3, paid: 20);
        var token = await store.TokenOfAsync(mine);
        using var phone = new TestPhone(api, store.Shop.Slug);

        var page = await phone.OpenAsync(token);
        Assert.Equal((3, OrderStatus.Open, 2, false), (page.Order!.Folio, page.Order!.Status, page.Order!.Ahead, page.Order!.Started));
        Assert.Equal((50m, 30m), (page.Order!.Total, page.Order!.Balance));
        Assert.Equal("Elotes de prueba", page.Store.Name);
        Assert.Equal("elote-en-vaso", Assert.Single(page.Order!.Items).ArtKey);
        Assert.False(page.Notices);
        Assert.True(page.CanAddMore);
        Assert.Single(page.Menu!.Products);

        // Ni el nombre del cliente ni nada de los otros dos pedidos sale en la respuesta.
        var raw = await phone.Http.GetStringAsync(phone.AddressOf(token), Token);
        Assert.DoesNotContain("Ana", raw, StringComparison.Ordinal);
        Assert.DoesNotContain(first.ToString(), raw, StringComparison.Ordinal);

        await store.FinishAsync(first, firstItem);
        Assert.Equal(1, (await phone.OpenOrderAsync(token)).Ahead);
        await store.FinishAsync(mine, myItem);
        var ready = await phone.OpenAsync(token);
        Assert.Equal((OrderStatus.Ready, 0), (ready.Order!.Status, ready.Order!.Ahead));
        Assert.NotNull(ready.Order!.ReadyAt);
        Assert.False(ready.CanAddMore);
        Assert.Null(ready.Menu);
    }

    [Fact]
    public async Task El_menu_solo_viaja_si_cambio_y_sin_lo_que_se_acabo()
    {
        using var store = await TestStore.CreateAsync(api);
        var token = await store.TokenOfAsync((await store.SellAsync()).OrderId);
        using var phone = new TestPhone(api, store.Shop.Slug);

        var page = await phone.OpenAsync(token);
        var address = $"{phone.AddressOf(token)}?menu={page.MenuRevision}";
        Assert.Null((await ApiHost.ReadAsync<JsonObject>(phone.Http.GetAsync(address, Token)))["menu"]);

        await store.Counter.ApplyAsync(store.CashierId, "product.setAvailable", new { productId = store.ProductId, available = false });
        var changed = (await ApiHost.ReadAsync<JsonObject>(phone.Http.GetAsync(address, Token)))["menu"]!;
        Assert.Empty(changed["products"]!.AsArray());
        Assert.Empty(changed["categories"]!.AsArray());
    }

    [Fact]
    public async Task Un_enlace_equivocado_o_de_otra_tienda_no_abre_nada()
    {
        using var store = await TestStore.CreateAsync(api);
        using var other = await TestStore.CreateAsync(api);
        var token = await store.TokenOfAsync((await store.SellAsync()).OrderId);
        using var phone = new TestPhone(api, other.Shop.Slug);
        using var lost = new TestPhone(api, "tienda-que-no-existe");
        using var right = new TestPhone(api, store.Shop.Slug);

        foreach (var address in new[]
        {
            phone.AddressOf(token), lost.AddressOf(token), right.AddressOf(new string('A', 22)), right.AddressOf(token.ToLowerInvariant() + "x"),
        })
        {
            using var response = await right.Http.GetAsync(address, Token);
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Contains("No encontramos este pedido", await response.Content.ReadAsStringAsync(Token), StringComparison.Ordinal);
        }

        Assert.Equal(1, (await right.OpenOrderAsync(token)).Folio);
    }

    [Fact]
    public async Task Deja_de_responder_doce_horas_despues_de_entregarse()
    {
        // Con su propio reloj: adelantarlo aquí vencería lo de las demás pruebas.
        using var store = await TestStore.CreateAsync(api);
        var (orderId, itemId) = await store.SellAsync(paid: 50);
        var token = await store.TokenOfAsync(orderId);
        using var phone = new TestPhone(api, store.Shop.Slug);
        await store.FinishAsync(orderId, itemId);
        await store.Counter.ApplyAsync(store.CashierId, "order.deliver", new { orderId }, api.Clock.GetUtcNow());

        api.Clock.Advance(TimeSpan.FromHours(11.9));
        Assert.Equal(OrderStatus.Delivered, (await phone.OpenOrderAsync(token)).Status);
        api.Clock.Advance(TimeSpan.FromHours(0.2));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, phone.Http.GetAsync(phone.AddressOf(token), Token));
    }

    [Fact]
    public async Task La_sesion_del_negocio_no_estorba_ni_ayuda()
    {
        using var store = await TestStore.CreateAsync(api);
        using var other = await TestStore.CreateAsync(api);
        var token = await store.TokenOfAsync((await store.SellAsync()).OrderId);

        // La dueña de otra tienda abre el enlace con su sesión abierta en el mismo navegador.
        var address = $"/api/public/{store.Shop.Slug}/orders/{token}";
        Assert.Equal(1, (await ApiHost.ReadAsync<Api.Customers.OrderPage>(other.Owner.GetAsync(address, Token))).Order!.Folio);
        await ApiHost.ExpectAsync(
            HttpStatusCode.NotFound, other.Owner.GetAsync($"/api/public/{other.Shop.Slug}/orders/{token}", Token));
    }

    [Fact]
    public async Task El_icono_de_inicio_es_Antojo_Listo_y_recuerda_desde_que_pedido_se_guardo()
    {
        using var store = await TestStore.CreateAsync(api, name: "Elotes Luna");
        var token = await store.TokenOfAsync((await store.SellAsync()).OrderId);
        using var phone = new TestPhone(api, store.Shop.Slug);

        using var response = await phone.Http.GetAsync($"/api/public/{store.Shop.Slug}/manifest?order={token}&code=abc", Token);
        Assert.Equal("application/manifest+json", response.Content.Headers.ContentType!.MediaType);
        var manifest = (await response.Content.ReadFromJsonAsync<JsonObject>(Token))!;
        const string home = ApiHost.CustomerOrigin + "/";
        Assert.Equal("Antojo Listo", manifest["short_name"]!.GetValue<string>());
        Assert.Equal(home, manifest["scope"]!.GetValue<string>());
        Assert.Equal(home, manifest["id"]!.GetValue<string>());
        Assert.Equal($"{home}?tienda={store.Shop.Slug}&pedido={token}&enlace=abc", manifest["start_url"]!.GetValue<string>());
        Assert.Equal("standalone", manifest["display"]!.GetValue<string>());
    }

    [Fact]
    public async Task El_dueno_apaga_los_agregados_desde_ajustes()
    {
        using var store = await TestStore.CreateAsync(api);
        var token = await store.TokenOfAsync((await store.SellAsync()).OrderId);
        using var phone = new TestPhone(api, store.Shop.Slug);

        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent,
            store.Owner.PutAsJsonAsync("/api/admin/settings", new BusinessSettings("Elotes", true, false, false, false), Token));
        Assert.False((await phone.OpenAsync(token)).CanAddMore);
        Assert.Equal("requests_off", await phone.AskForMoreAsync(token, store.ProductId));
    }
}
