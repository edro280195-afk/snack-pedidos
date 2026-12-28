using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Schedules;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Sync;

/// <summary>Qué recibe cada pantalla y cuándo.</summary>
public sealed class SyncTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Changes_solo_trae_los_pedidos_que_cambiaron()
    {
        using var store = await TestStore.CreateAsync(api);
        var (first, firstItem) = await store.SellAsync(1);
        await store.SellAsync(2);
        var revision = (await store.Counter.PingAsync()).Revision;

        var nothing = await store.Counter.StateAsync($"changes?since={revision}");
        Assert.Empty(nothing["orders"]!.AsArray());
        Assert.Null(nothing["catalog"]);
        Assert.Equal(store.DayId.ToString(), nothing["day"]!["id"]!.GetValue<string>());

        await store.Counter.ApplyAsync(store.CashierId, "item.setDone", new { orderId = first, itemId = firstItem, done = true });
        var one = await store.Counter.StateAsync($"changes?since={revision}");
        Assert.Equal(first.ToString(), Assert.Single(one["orders"]!.AsArray())!["id"]!.GetValue<string>());
        Assert.Null(one["catalog"]);
        Assert.Equal(revision + 1, one["revision"]!.GetValue<long>());

        await store.Counter.ApplyAsync(store.CashierId, "product.setAvailable", new { productId = store.ProductId, available = false });
        var menu = await store.Counter.StateAsync($"changes?since={revision + 1}");
        Assert.Empty(menu["orders"]!.AsArray());
        Assert.False(menu["catalog"]!["products"]![0]!["available"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Si_la_tableta_trae_una_revision_imposible_vuelve_a_empezar()
    {
        using var store = await TestStore.CreateAsync(api);
        Assert.Equal("snapshot_required", await ApiHost.ExpectAsync(HttpStatusCode.Conflict, store.Counter.Http.GetAsync("/api/device/changes?since=999", Token)));
        Assert.Equal("snapshot_required", await ApiHost.ExpectAsync(HttpStatusCode.Conflict, store.Counter.Http.GetAsync("/api/device/changes?since=-1", Token)));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, store.Counter.Http.GetAsync("/api/device/changes", Token));
    }

    [Fact]
    public async Task Cocina_recibe_los_pedidos_sin_nada_de_dinero()
    {
        using var store = await TestStore.CreateAsync(api);
        await store.SellAsync(paid: 50);
        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen);

        var state = await kitchen.StateAsync();
        var order = Assert.Single(state["orders"]!.AsArray())!;
        Assert.Single(order["items"]!.AsArray());
        Assert.All(["total", "balance", "payments", "publicToken"], field => Assert.Null(order[field]));
        Assert.Null(state["day"]!["openingCash"]);
        Assert.Null(state["day"]!["movements"]);
        Assert.Null(state["lastDay"]);
    }

    [Fact]
    public async Task El_historial_dice_quien_hizo_que_y_solo_se_ve_en_el_mostrador()
    {
        using var store = await TestStore.CreateAsync(api);
        var (orderId, itemId) = await store.SellAsync(paid: 50);
        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen, store.CashierId);
        await kitchen.ApplyAsync(store.CashierId, "item.setDone", new { orderId, itemId, done = true });
        await store.Counter.ApplyAsync(store.CashierId, "item.cancel", new { orderId, itemId, reason = "Salió mal" });

        var path = $"/api/device/orders/{orderId}/history";
        var entries = await ApiHost.ReadAsync<List<OrderHistoryEntry>>(store.Counter.Http.GetAsync(path, Token));
        Assert.Equal(
            ["1 producto por $50. Cobró $50 en efectivo", "Hizo Elotes de prueba grande", "Quitó Elotes de prueba grande: Salió mal"],
            entries.Select(entry => entry.Summary));
        Assert.Equal(["Mostrador", "Cocina", "Mostrador"], entries.Select(entry => entry.Device));
        Assert.All(entries, entry => Assert.False(string.IsNullOrEmpty(entry.Person)));

        Assert.Equal("wrong_device", await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, kitchen.Http.GetAsync(path, Token)));
        await ApiHost.ExpectAsync(
            HttpStatusCode.NotFound, store.Counter.Http.GetAsync($"/api/device/orders/{Guid.CreateVersion7()}/history", Token));
    }

    [Fact]
    public async Task La_diferencia_del_corte_solo_la_ve_quien_puede()
    {
        using var store = await TestStore.CreateAsync(api);
        await store.Counter.ApplyAsync(store.CashierId, "day.close", new
        {
            salesDayId = store.DayId,
            countedCash = 480,
            countedCard = 0,
            countedTransfer = 0,
            leftForNext = 100,
            differenceReason = "Di mal el cambio",
        });

        Assert.Equal(500, (await store.Counter.StateAsync())["lastDay"]!["totals"]!["expectedCash"]!.GetValue<decimal>());

        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, store.Owner.PutAsJsonAsync("/api/admin/settings", new BusinessSettings("Elotes", true, false, false, true), Token));
        var hidden = (await store.Counter.StateAsync())["lastDay"]!;
        Assert.Null(hidden["totals"]);
        Assert.Equal(100, hidden["leftForNext"]!.GetValue<decimal>());

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Counter.Http.PostAsync("/api/auth/logout", null, Token));
        Assert.Null((await store.Counter.StateAsync())["lastDay"]!["totals"]);
    }

    [Fact]
    public async Task La_tele_solo_recibe_numero_nombre_y_estado()
    {
        using var store = await TestStore.CreateAsync(api);
        await store.SellAsync(1, paid: 50);
        var (cancelled, _) = await store.SellAsync(2);
        await store.Counter.ApplyAsync(store.CashierId, "order.cancel", new { orderId = cancelled, reason = "Se fue" });
        using var tv = await api.PairTvAsync(store.Owner);

        var state = await ApiHost.ReadAsync<JsonObject>(tv.GetAsync("/api/device/snapshot", Token));
        Assert.Equal(["serverTime", "revision", "business", "orders"], state.Select(entry => entry.Key));
        Assert.Equal(["name", "logoUrl", "timezone", "opening"], state["business"]!.AsObject().Select(entry => entry.Key));
        Assert.Null(state["business"]!["logoUrl"]);
        Assert.Null(state["business"]!["opening"]);
        var order = Assert.Single(state["orders"]!.AsArray())!.AsObject();
        Assert.Equal(["id", "folio", "folioLetter", "customerName", "status", "createdAt", "readyAt"], order.Select(entry => entry.Key));
        Assert.Equal("Ana", order["customerName"]!.GetValue<string>());

        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent,
            store.Owner.PutAsJsonAsync("/api/admin/settings", new BusinessSettings("Elotes", true, false, false, true, ShowNamesOnTv: false), Token));
        var changes = await ApiHost.ReadAsync<JsonObject>(tv.GetAsync("/api/device/changes?since=1", Token));
        Assert.Null(Assert.Single(changes["orders"]!.AsArray())!["customerName"]);
    }

    [Fact]
    public async Task La_tele_dice_hasta_que_hora_esta_abierto()
    {
        using var store = await TestStore.CreateAsync(api);
        using var tv = await api.PairTvAsync(store.Owner);

        // Abre las 24 horas, los siete días: siempre hay algo abierto.
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent,
            store.Owner.PutAsJsonAsync(
                "/api/admin/hours/week",
                new SaveWeekRequest([.. Enumerable.Range(0, 7).Select(day => new WeekdayHours(day, new TimeOnly(5, 0), new TimeOnly(5, 0)))]),
                ApiHost.Json,
                Token));

        var state = await ApiHost.ReadAsync<TvState>(tv.GetAsync("/api/device/snapshot", Token));
        Assert.NotNull(state.Business.Opening);
        Assert.InRange(state.ServerTime, state.Business.Opening.OpensAt, state.Business.Opening.ClosesAt);
        Assert.Equal("America/Matamoros", state.Business.Timezone);
    }

    [Fact]
    public async Task La_tele_no_puede_mandar_ningun_cambio()
    {
        using var store = await TestStore.CreateAsync(api);
        using var tv = await api.PairTvAsync(store.Owner);
        using var tablet = new TestTablet(api, tv, new CookieContainer());
        foreach (var type in SnackPedidos.Api.Commands.CommandCatalog.All.Keys)
        {
            Assert.Equal("wrong_device", await tablet.TryAsync(store.CashierId, type, new { }));
        }
    }

    [Fact]
    public async Task El_mostrador_sabe_cuando_vio_a_cocina_por_ultima_vez()
    {
        using var store = await TestStore.CreateAsync(api);
        Assert.Null((await store.Counter.PingAsync()).KitchenSeenAt);

        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen);
        await kitchen.PingAsync();
        var first = (await store.Counter.PingAsync()).KitchenSeenAt!.Value;

        api.Clock.Advance(TimeSpan.FromSeconds(30));
        var silent = await store.Counter.PingAsync();
        Assert.Equal(first, silent.KitchenSeenAt);
        Assert.True(silent.ServerTime - first >= TimeSpan.FromSeconds(30));

        await kitchen.PingAsync();
        Assert.True((await store.Counter.PingAsync()).KitchenSeenAt > first);
    }

    [Fact]
    public async Task Un_pedido_de_ayer_que_debe_dinero_sigue_a_la_vista()
    {
        using var store = await TestStore.CreateAsync(api);
        var (orderId, itemId) = await store.SellAsync(paid: 50);
        await store.Counter.ApplyAsync(store.CashierId, "item.setDone", new { orderId, itemId, done = true });
        await store.Counter.ApplyAsync(store.CashierId, "order.deliver", new { orderId });
        await store.Counter.ApplyAsync(store.CashierId, "day.close", new
        {
            salesDayId = store.DayId,
            countedCash = 550,
            countedCard = 0,
            countedTransfer = 0,
            leftForNext = 0,
        });
        Assert.Empty((await store.Counter.StateAsync())["orders"]!.AsArray());

        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, store.Owner.PutAsJsonAsync("/api/admin/settings", new BusinessSettings("Elotes", true, true, true, true), Token));
        await store.Counter.ApplyAsync(store.CashierId, "day.open", new { salesDayId = Guid.CreateVersion7(), openingCash = 0 });
        await store.Counter.ApplyAsync(store.CashierId, "item.cancel", new { orderId, itemId, reason = "Llegó frío" });

        var order = Assert.Single((await store.Counter.StateAsync())["orders"]!.AsArray())!;
        Assert.Equal(-50, order["balance"]!.GetValue<decimal>());
        Assert.Equal(store.DayId.ToString(), order["salesDayId"]!.GetValue<string>());
    }
}
