using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Customers;
using SnackPedidos.Api.Devices;
using SnackPedidos.Api.Stores;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Push;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Customers;

/// <summary>Un pedido de la app llega aunque la tableta de Mostrador esté dormida o en otra cosa.</summary>
public sealed class CounterCallTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static readonly TimeSpan Asleep = TimeSpan.FromMinutes(40);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Con_la_tableta_dormida_se_sigue_recibiendo_y_se_le_llama()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var tablet = await TurnOnAsync(store.Counter);
        api.Clock.Advance(Asleep);

        Assert.True((await ReadStoreAsync(phone, store)).Receiving);
        await PlaceAsync(phone, store);
        var id = await PickupIdAsync(store);

        var call = await tablet.WaitAsync(1);
        Assert.Equal((CounterCalls.Waiting, id, true), (call.Kind, call.Pickup, call.WakesUp));
        Assert.InRange(int.Parse(call.Data["seconds"], System.Globalization.CultureInfo.InvariantCulture), 290, 300);
        Assert.Equal($"{call.Data["seconds"]}s", call.Ttl);
        Assert.Equal((await DevicesAsync(store)).Single(device => device.Alerts).Id, Guid.Parse(call.Data["device"]));
    }

    [Fact]
    public async Task Por_Google_no_pasa_nada_del_cliente_ni_de_la_tienda()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var tablet = await TurnOnAsync(store.Counter);
        await PlaceAsync(phone, store);

        var call = await tablet.WaitAsync(1);
        Assert.Equal(["device", "kind", "pickup", "seconds"], call.Data.Keys.Order());
        foreach (var secret in (string[])["Luis", phone.Number, "Elotes", store.Shop.Slug, "50"])
        {
            Assert.DoesNotContain(secret, string.Join(' ', call.Data["kind"], call.Raw.Replace(tablet.Token, string.Empty, StringComparison.Ordinal)
                .Replace(call.Data["device"], string.Empty, StringComparison.Ordinal)
                .Replace(call.Data["pickup"], string.Empty, StringComparison.Ordinal)), StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public async Task Sin_avisos_encendidos_una_tableta_dormida_no_cuenta()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var tablet = await TurnOnAsync(store.Counter);
        Assert.True((await TurnOffAsync(store.Counter)).Wanted);
        Assert.DoesNotContain(await DevicesAsync(store), device => device.Alerts);

        api.Clock.Advance(Asleep);
        Assert.False((await ReadStoreAsync(phone, store)).Receiving);
        Assert.Equal("pickups_away", (await phone.PlaceAsync(50, [new PickupItem(store.ProductId, [])])).Code);
        Assert.Empty(tablet.Received);
    }

    [Fact]
    public async Task Si_deja_a_alguien_sin_contestar_ya_no_se_recibe_hasta_que_abran_la_app()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        using var other = new TestPhone(api, store.Shop.Slug);
        var tablet = await TurnOnAsync(store.Counter);
        api.Clock.Advance(Asleep);
        await PlaceAsync(phone, store);
        await tablet.WaitAsync(1);

        api.Clock.Advance(TimeSpan.FromMinutes(5.1));
        await api.Services.GetRequiredService<PickupWatch>().ExpireDueAsync(store.Shop.BusinessId, Token);
        var missed = await tablet.WaitAsync(2);
        Assert.Equal((CounterCalls.Missed, true), (missed.Kind, missed.WakesUp));
        Assert.False((await ReadStoreAsync(other, store)).Receiving);
        Assert.Equal("pickups_away", (await other.PlaceAsync(50, [new PickupItem(store.ProductId, [])])).Code);

        await store.Counter.PingAsync();
        api.Clock.Advance(Asleep);
        Assert.Null((await other.PlaceAsync(50, [new PickupItem(store.ProductId, [])])).Code);
        await tablet.WaitAsync(3);
    }

    [Fact]
    public async Task Una_tableta_que_no_se_ha_usado_hoy_no_cuenta()
    {
        using var store = await OpenAsync(open: false);
        using var phone = new TestPhone(api, store.Shop.Slug);
        using var forgotten = await store.LinkAsync(DeviceRole.Counter);
        await TurnOnAsync(forgotten);
        api.Clock.Advance(TimeSpan.FromHours(20));
        await OpenDayAsync(store);
        Assert.True((await ReadStoreAsync(phone, store)).Receiving);

        api.Clock.Advance(Asleep);
        Assert.False((await ReadStoreAsync(phone, store)).Receiving);
    }

    [Fact]
    public async Task Al_contestarlo_en_un_equipo_los_demas_dejan_de_sonar()
    {
        using var store = await OpenAsync();
        using var second = await store.LinkAsync(DeviceRole.Counter, store.CashierId);
        using var phone = new TestPhone(api, store.Shop.Slug);
        var (one, two) = (await TurnOnAsync(store.Counter), await TurnOnAsync(second));
        await PlaceAsync(phone, store);
        var id = await PickupIdAsync(store);
        await Task.WhenAll(one.WaitAsync(1), two.WaitAsync(1));

        await store.Counter.ApplyAsync(store.CashierId, "pickup.accept", new { orderId = id, folio = 1, minutes = 15 }, api.Clock.GetUtcNow());
        var hush = await two.WaitAsync(2);
        Assert.Equal((CounterCalls.Answered, id, false), (hush.Kind, hush.Pickup, hush.WakesUp));
    }

    [Fact]
    public async Task Solo_se_despierta_a_la_que_duerme_y_tambien_para_que_se_calle()
    {
        using var store = await OpenAsync();
        using var second = await store.LinkAsync(DeviceRole.Counter, store.CashierId);
        using var phone = new TestPhone(api, store.Shop.Slug);
        var (inUse, asleep) = (await TurnOnAsync(store.Counter), await TurnOnAsync(second));
        api.Clock.Advance(Asleep);
        await store.Counter.PingAsync();
        await PlaceAsync(phone, store);
        var id = await PickupIdAsync(store);
        Assert.False((await inUse.WaitAsync(1)).WakesUp);
        Assert.True((await asleep.WaitAsync(1)).WakesUp);

        await store.Counter.ApplyAsync(store.CashierId, "pickup.accept", new { orderId = id, folio = 1, minutes = 15 }, api.Clock.GetUtcNow());
        var hush = await asleep.WaitAsync(2);
        Assert.Equal((CounterCalls.Answered, id, true), (hush.Kind, hush.Pickup, hush.WakesUp));
        Assert.False((await inUse.WaitAsync(2)).WakesUp);
    }

    [Fact]
    public async Task Si_el_cliente_se_arrepiente_deja_de_sonar()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var tablet = await TurnOnAsync(store.Counter);
        var token = await PlaceAsync(phone, store);
        await tablet.WaitAsync(1);

        Assert.Null(await phone.CancelAsync(token));
        Assert.Equal(CounterCalls.Answered, (await tablet.WaitAsync(2)).Kind);
    }

    [Fact]
    public async Task Repetir_por_mala_senal_no_hace_sonar_dos_veces()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var tablet = await TurnOnAsync(store.Counter);
        var requestId = Guid.CreateVersion7();
        PickupItem[] items = [new PickupItem(store.ProductId, [])];
        Assert.NotNull((await phone.PlaceAsync(50, items, requestId: requestId)).Token);
        await tablet.WaitAsync(1);
        Assert.NotNull((await phone.PlaceAsync(50, items, requestId: requestId)).Token);
        await Task.Delay(300, Token);
        Assert.Single(tablet.Received);
    }

    [Fact]
    public async Task Una_falla_de_Google_se_reintenta_y_un_pase_vencido_se_renueva()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var tablet = await TurnOnAsync(store.Counter);
        var push = api.Services.GetRequiredService<TabletPushClient>();
        var message = new TabletMessage(new Dictionary<string, string> { ["kind"] = "prueba" }, TimeSpan.FromMinutes(1), WakesUp: true);
        Assert.Equal(PushOutcome.Sent, (await push.SendAsync(tablet.Token, message, Token)).Outcome);

        api.Tablets.RevokePasses();
        Assert.Equal(PushOutcome.TryAgain, (await push.SendAsync(tablet.Token, message, Token)).Outcome);
        Assert.Equal(PushOutcome.Sent, (await push.SendAsync(tablet.Token, message, Token)).Outcome);
        Assert.Equal(PushOutcome.Sent, (await push.SendAsync(tablet.Token, message, Token)).Outcome);
        Assert.Equal(1, api.Tablets.PassesGiven);

        tablet.Failures.Enqueue(HttpStatusCode.ServiceUnavailable);
        await PlaceAsync(phone, store);
        Assert.Equal(CounterCalls.Waiting, (await tablet.WaitAsync(4)).Kind);
    }

    [Fact]
    public async Task Si_desinstalan_la_app_esa_tableta_deja_de_contar()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        api.Tablets.Uninstall(await TurnOnAsync(store.Counter));
        await PlaceAsync(phone, store);
        for (var tries = 0; tries < 100 && (await DevicesAsync(store)).Any(device => device.Alerts); tries++)
        {
            await Task.Delay(50, Token);
        }

        Assert.DoesNotContain(await DevicesAsync(store), device => device.Alerts);
        api.Clock.Advance(Asleep);
        Assert.False((await ReadStoreAsync(phone, store)).Receiving);
    }

    [Fact]
    public async Task Solo_suena_la_tienda_a_la_que_le_pidieron()
    {
        using var store = await OpenAsync();
        using var other = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var (mine, theirs) = (await TurnOnAsync(store.Counter), await TurnOnAsync(other.Counter));
        await PlaceAsync(phone, store);
        await mine.WaitAsync(1);
        await Task.Delay(300, Token);
        Assert.Empty(theirs.Received);
    }

    [Fact]
    public async Task Solo_un_mostrador_vinculado_enciende_avisos_y_al_quitarlo_se_apagan()
    {
        using var store = await OpenAsync();
        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen);
        var alerts = api.Tablets.Install();
        Assert.False((await AskAsync(kitchen, alerts.Token)).On);
        Assert.False((await TurnOffAsync(kitchen)).Wanted);
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, api.OpenBrowser().PutAsJsonAsync("/api/device/alerts", new AlertsRequest(alerts.Token), Token));
        await ApiHost.ExpectAsync(
            HttpStatusCode.BadRequest, store.Counter.Http.PutAsJsonAsync("/api/device/alerts", new AlertsRequest("https://otra.parte/x"), Token));

        // La misma tableta vinculada otra vez no suena dos veces.
        using var again = await store.LinkAsync(DeviceRole.Counter);
        Assert.True((await AskAsync(store.Counter, alerts.Token)).On);
        Assert.True((await AskAsync(again, alerts.Token)).On);
        var on = Assert.Single(await DevicesAsync(store), device => device.Alerts);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.DeleteAsync($"/api/admin/devices/{on.Id}", Token));
        Assert.Null(await store.QueryAsync(db => db.Set<Device>().Where(device => device.Id == on.Id).Select(device => device.AlertToken).SingleAsync(Token)));
    }

    [Fact]
    public void Sin_la_cuenta_de_Firebase_arranca_y_con_una_rota_lo_dice_sin_ensenarla()
    {
        var problems = new List<string>();
        Assert.Null(TabletPushSettings.Read(With(null), problems));
        Assert.Null(TabletPushSettings.Read(With("  "), problems));
        Assert.Empty(problems);

        var settings = TabletPushSettings.Read(With(TabletInbox.Account), problems)!;
        Assert.Empty(problems);
        Assert.DoesNotContain("PRIVATE KEY", settings.ToString(), StringComparison.Ordinal);

        foreach (var broken in (string[])["no es json", "[]", """{"project_id":"x"}""", """{"project_id":"x","client_email":"y","private_key":"secreto-roto"}"""])
        {
            problems.Clear();
            Assert.Null(TabletPushSettings.Read(With(broken), problems));
            Assert.DoesNotContain("secreto-roto", Assert.Single(problems), StringComparison.Ordinal);
        }
    }

    private static IConfiguration With(string? account) =>
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { [TabletPushSettings.Name] = account }).Build();

    private async Task<TestStore> OpenAsync(bool open = true)
    {
        var store = await TestStore.CreateAsync(api, open: false, name: "Elotes Luna");
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.PostAsync("/api/admin/plan/start", null, Token));
        await ApiHost.ExpectAsync(HttpStatusCode.OK, store.Owner.PutAsJsonAsync(
            "/api/admin/storefront",
            new StorefrontData(true, "Hidalgo 120, Centro", "Tamaulipas", "Mante", 22.74m, -98.97m, null, TakesOrders: true),
            Token));
        if (open)
        {
            await OpenDayAsync(store);
        }

        return store;
    }

    private async Task OpenDayAsync(TestStore store)
    {
        await store.Counter.ApplyAsync(store.CashierId, "day.open", new { salesDayId = store.DayId, openingCash = 500 }, api.Clock.GetUtcNow());
        await store.Counter.PingAsync();
    }

    private static Task<AlertsAnswer> AskAsync(TestTablet tablet, string token) =>
        ApiHost.ReadAsync<AlertsAnswer>(tablet.Http.PutAsJsonAsync("/api/device/alerts", new AlertsRequest(token), Token));

    private static Task<AlertsOffAnswer> TurnOffAsync(TestTablet tablet) =>
        ApiHost.ReadAsync<AlertsOffAnswer>(tablet.Http.DeleteAsync("/api/device/alerts", Token));

    private async Task<TestAlerts> TurnOnAsync(TestTablet tablet)
    {
        var alerts = api.Tablets.Install();
        Assert.True((await AskAsync(tablet, alerts.Token)).On);
        return alerts;
    }

    private static Task<List<DeviceListItem>> DevicesAsync(TestStore store) =>
        ApiHost.ReadAsync<List<DeviceListItem>>(store.Owner.GetAsync("/api/admin/devices", Token));

    private static Task<StorePage> ReadStoreAsync(TestPhone phone, TestStore store) =>
        ApiHost.ReadAsync<StorePage>(phone.Http.GetAsync($"/api/public/{store.Shop.Slug}/store", Token));

    private static async Task<string> PlaceAsync(TestPhone phone, TestStore store)
    {
        var (token, code) = await phone.PlaceAsync(50, [new PickupItem(store.ProductId, [])]);
        Assert.Null(code);
        return token!;
    }

    private static Task<Guid> PickupIdAsync(TestStore store) => store.QueryAsync(
        db => db.Set<PickupRequest>().Where(pickup => pickup.Status == PickupStatus.Pending).Select(pickup => pickup.Id).SingleAsync(Token));
}
