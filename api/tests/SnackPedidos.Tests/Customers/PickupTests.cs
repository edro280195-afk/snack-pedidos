using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SnackPedidos.Api.Customers;
using SnackPedidos.Api.Stores;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Customers;

/// <summary>"Pide y recoge": lo que alguien ordena desde la app y la tienda contesta.</summary>
public sealed class PickupTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Llega_a_cocina_solo_despues_de_aceptarlo_y_se_paga_al_recoger()
    {
        using var store = await OpenAsync();
        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen);
        using var phone = new TestPhone(api, store.Shop.Slug);
        var token = await PlaceAsync(phone, store, withExtra: true);
        await phone.SubscribeAsync(token);

        var waiting = await phone.OpenAsync(token);
        Assert.True(waiting.Notices);
        Assert.Equal((PickupStatus.Pending, "Luis", 60m), (waiting.Pickup!.Status, waiting.Pickup.CustomerName, waiting.Pickup.Total));
        Assert.Equal(("elote-en-vaso", 60m), (Assert.Single(waiting.Pickup.Items).ArtKey, waiting.Pickup.Items[0].UnitPrice));
        Assert.Equal("Hidalgo 120, Centro", waiting.Store.Place!.Address);

        var counter = await store.Counter.StateAsync();
        var asked = Assert.Single(counter["pickups"]!.AsArray())!;
        Assert.Equal(("Luis", 60m), (asked["customerName"]!.GetValue<string>(), asked["total"]!.GetValue<decimal>()));
        Assert.Equal((phone.Number, 0), (asked["phone"]!.GetValue<string>(), asked["collected"]!.GetValue<int>()));
        Assert.Empty(counter["orders"]!.AsArray());
        var inKitchen = await kitchen.StateAsync();
        Assert.Empty(inKitchen["orders"]!.AsArray());
        Assert.Empty(inKitchen["pickups"]!.AsArray());

        var orderId = asked["id"]!.GetValue<Guid>();
        await AcceptAsync(store, orderId, minutes: 20);

        var cooking = Assert.Single((await kitchen.StateAsync())["orders"]!.AsArray())!;
        Assert.Equal(("customer", "Luis"), (cooking["source"]!.GetValue<string>(), cooking["customerName"]!.GetValue<string>()));
        Assert.Null(cooking["total"]);
        Assert.Null(cooking["phone"]);
        Assert.Equal(phone.Number, Assert.Single((await store.Counter.StateAsync())["orders"]!.AsArray())!["phone"]!.GetValue<string>());

        // La misma página ya es la de su pedido, con la hora que le dijeron.
        var page = await phone.OpenAsync(token);
        Assert.Null(page.Pickup);
        Assert.Equal((OrderStatus.Open, 60m, 60m), (page.Order!.Status, page.Order.Total, page.Order.Balance));
        Assert.InRange(page.Order.PromisedAt!.Value - page.ServerTime, TimeSpan.FromMinutes(19), TimeSpan.FromMinutes(20));
        Assert.Equal("Hidalgo 120, Centro", page.Store.Place!.Address);
        var answer = await WaitForPushAsync(phone, 1);
        Assert.Equal("¡Pedido aceptado!", answer.Title);
        Assert.Matches(@"^Elotes Luna lo tiene como a las \d{1,2}:\d{2} [ap]\.m\.$", answer.Body);
        Assert.Equal($"/{store.Shop.Slug}/p/{token}", answer.Path);

        // "¡Antojo listo!" le llega sin volver a pedirlo.
        await store.FinishAsync(orderId, page.Order.Items[0].Id);
        api.Clock.Advance(TimeSpan.FromSeconds(11));
        await api.Services.GetRequiredService<NoticeSender>().SendDueAsync(store.Shop.BusinessId, Token);
        Assert.Equal("¡Antojo listo!", (await WaitForPushAsync(phone, 2)).Title);

        await store.Counter.ApplyAsync(
            store.CashierId, "payment.add", new { orderId, paymentId = Guid.CreateVersion7(), kind = "payment", method = "cash", amount = 60, tendered = 100 });
        await store.Counter.ApplyAsync(store.CashierId, "order.deliver", new { orderId });
        await store.Counter.ApplyAsync(
            store.CashierId, "day.close",
            new { salesDayId = store.DayId, countedCash = 560, countedCard = 0, countedTransfer = 0, leftForNext = 500 });

        var history = await ApiHost.ReadAsync<JsonArray>(store.Counter.Http.GetAsync($"/api/device/orders/{orderId}/history", Token));
        Assert.Contains(history, entry => entry!["summary"]!.GetValue<string>() == "Aceptó el pedido de la app: 1 producto por $60, en 20 minutos");
    }

    [Fact]
    public async Task Si_nadie_contesta_en_cinco_minutos_se_cancela_solo_y_se_le_avisa()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var token = await PlaceAsync(phone, store);
        await phone.SubscribeAsync(token);
        var id = await PickupIdAsync(store);

        api.Clock.Advance(TimeSpan.FromMinutes(4));
        await ExpireAsync(store);
        Assert.Equal(PickupStatus.Pending, (await phone.OpenPickupAsync(token)).Status);

        api.Clock.Advance(TimeSpan.FromMinutes(1.1));
        var before = (await store.Counter.PingAsync()).Revision;
        await ExpireAsync(store);
        await ExpireAsync(store);
        Assert.Equal(before + 1, (await store.Counter.PingAsync()).Revision);
        Assert.Equal(PickupStatus.Expired, (await phone.OpenPickupAsync(token)).Status);
        Assert.Empty((await store.Counter.StateAsync())["pickups"]!.AsArray());
        Assert.Equal("pickup_expired", await store.Counter.TryAsync(store.CashierId, "pickup.accept", Accept(id), api.Clock.GetUtcNow()));
        Assert.Equal("No contestaron tu pedido", (await WaitForPushAsync(phone, 1)).Title);
        Assert.Equal(1, phone.Push.Attempts);

        // Ya puede pedir otra vez.
        await store.Counter.PingAsync();
        Assert.NotNull((await phone.PlaceAsync(50, [new PickupItem(store.ProductId, [])])).Token);
    }

    [Fact]
    public async Task Se_vence_sin_que_nadie_lo_empuje_y_se_retoma_al_arrancar()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var token = await PlaceAsync(phone, store);
        await store.EditAsync(async db =>
        {
            var pickup = await db.Set<PickupRequest>().SingleAsync(Token);
            pickup.ExpiresAt = api.Clock.GetUtcNow().AddSeconds(1);
        });

        // Lo mismo que hace un servidor que acaba de arrancar.
        await api.Services.GetRequiredService<PickupWatch>().StartAsync(Token);
        for (var tries = 0; tries < 100 && (await phone.OpenPickupAsync(token)).Status == PickupStatus.Pending; tries++)
        {
            await Task.Delay(100, Token);
        }

        Assert.Equal(PickupStatus.Expired, (await phone.OpenPickupAsync(token)).Status);
    }

    [Fact]
    public async Task Al_rechazarlo_el_cliente_lee_por_que()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var token = await PlaceAsync(phone, store);
        await phone.SubscribeAsync(token);
        await using var live = phone.Connect(token);
        var changed = new TaskCompletionSource<OrderChangedMessage>();
        live.On<OrderChangedMessage>(OrderHub.ChangedEvent, changed.SetResult);
        await live.StartAsync(Token);

        var orderId = await PickupIdAsync(store);
        await store.Counter.ApplyAsync(store.CashierId, "pickup.reject", new { orderId, reason = "Hay mucha gente" });
        Assert.True((await changed.Task.WaitAsync(TimeSpan.FromSeconds(5), Token)).Reload);
        var page = await phone.OpenPickupAsync(token);
        Assert.Equal((PickupStatus.Rejected, "Hay mucha gente"), (page.Status, page.RejectReason));
        var push = await WaitForPushAsync(phone, 1);
        Assert.Equal(("No pudieron tomar tu pedido", "Elotes Luna: Hay mucha gente"), (push.Title, push.Body));
        Assert.Equal(0, await store.QueryAsync(db => db.Set<CustomerOrder>().CountAsync(Token)));
    }

    [Fact]
    public async Task Repetir_por_mala_senal_no_lo_pide_dos_veces()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var requestId = Guid.CreateVersion7();
        PickupItem[] items = [new(store.ProductId, [])];
        var (first, _) = await phone.PlaceAsync(50, items, requestId: requestId);

        // Se perdió la respuesta, y con ella la credencial del celular.
        using var again = new TestPhone(api, store.Shop.Slug);
        Assert.Equal(first, (await again.PlaceAsync(50, items, requestId: requestId)).Token);
        Assert.Equal(1, await store.QueryAsync(db => db.Set<PickupRequest>().CountAsync(Token)));
        Assert.Equal("pickup_in_progress", (await again.PlaceAsync(50, items)).Code);
    }

    [Fact]
    public async Task Uno_a_la_vez_por_celular_y_por_tienda()
    {
        using var store = await OpenAsync();
        using var other = await OpenAsync();
        var browser = new CookieContainer();
        using var phone = new TestPhone(api, store.Shop.Slug, browser);
        using var elsewhere = new TestPhone(api, other.Shop.Slug, browser);
        using var neighbor = new TestPhone(api, store.Shop.Slug);
        await PlaceAsync(phone, store);
        PickupItem[] items = [new(store.ProductId, [])];
        Assert.Equal("pickup_in_progress", (await phone.PlaceAsync(50, items)).Code);
        await PlaceAsync(elsewhere, other);

        var orderId = await PickupIdAsync(store);
        await AcceptAsync(store, orderId);
        Assert.Equal("pickup_in_progress", (await phone.PlaceAsync(50, items)).Code);
        await PlaceAsync(neighbor, store);

        var itemId = await store.QueryAsync(db => db.Set<OrderItem>().Where(item => item.OrderId == orderId).Select(item => item.Id).SingleAsync(Token));
        await store.FinishAsync(orderId, itemId);
        await store.Counter.ApplyAsync(
            store.CashierId, "payment.add", new { orderId, paymentId = Guid.CreateVersion7(), kind = "payment", method = "card", amount = 50 });
        await store.Counter.ApplyAsync(store.CashierId, "order.deliver", new { orderId });
        Assert.NotNull((await phone.PlaceAsync(50, items)).Token);
    }

    [Fact]
    public async Task A_quien_no_paso_por_su_pedido_se_le_puede_dejar_de_recibir()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var token = await PlaceAsync(phone, store);
        var orderId = await PickupIdAsync(store);
        await AcceptAsync(store, orderId);
        var cancel = new { orderId, reason = "No pasó por él", blockCustomer = true };
        PickupItem[] items = [new(store.ProductId, [])];
        using var again = new TestPhone(api, store.Shop.Slug) { Number = phone.Number };

        // Deshacer la cancelación también quita el bloqueo.
        await store.Counter.ApplyAsync(store.CashierId, "order.cancel", cancel);
        Assert.Equal("pickup_blocked", (await phone.PlaceAsync(50, items)).Code);
        await store.Counter.ApplyAsync(store.CashierId, "order.undoCancel", new { orderId });
        Assert.Empty(await ReadBlockedAsync(store));

        await store.Counter.ApplyAsync(store.CashierId, "order.cancel", cancel);
        var blocked = Assert.Single(await ReadBlockedAsync(store));
        Assert.Equal("Luis", blocked.Name);

        // Ni con otro celular, ni borrando sus datos, ni cambiando de número en el mismo.
        Assert.Equal("pickup_blocked", (await again.PlaceAsync(50, items)).Code);
        phone.Number = "8110000001";
        Assert.Equal("pickup_blocked", (await phone.PlaceAsync(50, items)).Code);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, phone.Http.DeleteAsync(phone.AddressOf(token, "/push"), Token));
        phone.Number = again.Number;
        Assert.Equal("pickup_blocked", (await phone.PlaceAsync(50, items)).Code);

        // Solo el dueño de esa tienda lo ve y lo perdona.
        using var other = await OpenAsync();
        Assert.Empty(await ReadBlockedAsync(other));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, other.Owner.DeleteAsync($"/api/admin/storefront/blocked/{blocked.Id}", Token));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.DeleteAsync($"/api/admin/storefront/blocked/{blocked.Id}", Token));
        Assert.NotNull((await phone.PlaceAsync(50, items)).Token);
    }

    [Theory]
    [InlineData("899 123 4567", "8991234567")]
    [InlineData("+52 (899) 123-4567", "8991234567")]
    [InlineData("5218991234567", "8991234567")]
    [InlineData("5512345678", "5512345678")]
    [InlineData("5212345678", "5212345678")]
    [InlineData("899123456", null)]
    [InlineData("89912345678", null)]
    [InlineData("1234567890", null)]
    [InlineData("9999999999", null)]
    [InlineData("sin teléfono", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Lee_el_telefono_como_lo_escriba(string? text, string? expected)
    {
        Assert.Equal(expected is not null, PhoneNumber.TryRead(text, out var digits));
        Assert.Equal(expected, digits);
    }

    [Fact]
    public async Task Sin_telefono_no_se_puede_pedir_y_uno_por_numero_a_la_vez()
    {
        using var store = await OpenAsync();
        PickupItem[] items = [new(store.ProductId, [])];
        using var phone = new TestPhone(api, store.Shop.Slug) { Number = "123" };
        Assert.Equal("phone_invalid", (await phone.PlaceAsync(50, items)).Code);

        phone.Number = "899 765 4321";
        await PlaceAsync(phone, store);
        using var other = new TestPhone(api, store.Shop.Slug) { Number = "+528997654321" };
        Assert.Equal("pickup_in_progress", (await other.PlaceAsync(50, items)).Code);
    }

    [Fact]
    public async Task Dice_si_ya_ha_recogido_y_el_telefono_se_borra_con_el_corte()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        await PlaceAsync(phone, store);
        var first = await PickupIdAsync(store);
        await AcceptAsync(store, first);
        var order = Assert.Single((await store.Counter.StateAsync())["orders"]!.AsArray())!;
        await store.FinishAsync(first, order["items"]![0]!["id"]!.GetValue<Guid>());
        await store.Counter.ApplyAsync(
            store.CashierId, "payment.add",
            new { orderId = first, paymentId = Guid.CreateVersion7(), kind = "payment", method = "cash", amount = 50, tendered = 50 });
        await store.Counter.ApplyAsync(store.CashierId, "order.deliver", new { orderId = first });

        // Se reconoce por su teléfono, aunque cambie de celular.
        using var again = new TestPhone(api, store.Shop.Slug) { Number = phone.Number };
        await PlaceAsync(again, store);
        Assert.Equal(1, Assert.Single((await store.Counter.StateAsync())["pickups"]!.AsArray())!["collected"]!.GetValue<int>());

        await store.Counter.ApplyAsync(
            store.CashierId, "day.close",
            new { salesDayId = store.DayId, countedCash = 550, countedCard = 0, countedTransfer = 0, leftForNext = 500 });
        Assert.Equal((2, 0), await store.QueryAsync(async db => (
            await db.Set<PickupRequest>().CountAsync(Token), await db.Set<PickupRequest>().CountAsync(pickup => pickup.Phone != null, Token))));
    }

    [Fact]
    public async Task Si_al_llamar_resulta_broma_se_rechaza_y_se_bloquea()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        await PlaceAsync(phone, store);
        await store.Counter.ApplyAsync(
            store.CashierId, "pickup.reject", new { orderId = await PickupIdAsync(store), reason = "No contestó el teléfono", blockCustomer = true });
        Assert.Equal("Luis", Assert.Single(await ReadBlockedAsync(store)).Name);
        Assert.Equal("pickup_blocked", (await phone.PlaceAsync(50, [new PickupItem(store.ProductId, [])])).Code);
    }

    [Fact]
    public async Task Cancelar_un_pedido_del_mostrador_no_bloquea_a_nadie()
    {
        using var store = await OpenAsync();
        var (orderId, _) = await store.SellAsync();
        await store.Counter.ApplyAsync(store.CashierId, "order.cancel", new { orderId, reason = "Se arrepintió", blockCustomer = true });
        Assert.Empty(await ReadBlockedAsync(store));
    }

    [Fact]
    public async Task Solo_se_puede_si_hay_alguien_para_contestar()
    {
        using var store = await OpenAsync(sellsNow: false);
        using var phone = new TestPhone(api, store.Shop.Slug);
        PickupItem[] items = [new(store.ProductId, [])];
        async Task ExpectAsync(string? code)
        {
            Assert.Equal(code is null, (await ReadStoreAsync(phone, store)).Receiving);
            if (code is not null)
            {
                Assert.Equal(code, (await phone.PlaceAsync(50, items)).Code);
            }
        }

        // La caja todavía no abre.
        await ExpectAsync("pickups_away");
        await store.Counter.ApplyAsync(store.CashierId, "day.open", new { salesDayId = store.DayId, openingCash = 500 });
        await ExpectAsync(null);

        // Fuera de su horario.
        var today = DateOnly.FromDateTime(api.Clock.GetUtcNow().UtcDateTime);
        await store.EditAsync(db =>
        {
            db.Add(new BusinessHours { Weekday = today.AddDays(3).DayOfWeek, OpensAt = new TimeOnly(10, 0), ClosesAt = new TimeOnly(11, 0) });
            return Task.CompletedTask;
        });
        await ExpectAsync("pickups_away");
        await store.EditAsync(db => db.Set<BusinessHours>().ExecuteDeleteAsync(Token));

        // Nadie viendo el mostrador.
        api.Clock.Advance(TimeSpan.FromMinutes(2));
        await ExpectAsync("pickups_away");
        await store.Counter.PingAsync();
        await ExpectAsync(null);

        // El dueño lo apaga, o quita su tienda.
        await SaveAsync(store, takesOrders: false);
        Assert.False((await ReadStoreAsync(phone, store)).Store.TakesOrders);
        await ExpectAsync("pickups_off");
        await SaveAsync(store, listed: false);
        Assert.Equal("pickups_off", (await phone.PlaceAsync(50, items)).Code);
    }

    [Fact]
    public async Task En_practica_no_se_reciben()
    {
        using var store = await TestStore.CreateAsync(api);
        await SaveAsync(store);
        using var phone = new TestPhone(api, store.Shop.Slug);
        Assert.Equal("pickups_off", (await phone.PlaceAsync(50, [new PickupItem(store.ProductId, [])])).Code);
    }

    [Fact]
    public async Task El_precio_lo_pone_el_servidor()
    {
        using var store = await OpenAsync();
        using var other = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        PickupItem[] items = [new(store.ProductId, [store.OptionId]), new(store.ProductId, [])];
        Assert.Equal("prices_changed", (await phone.PlaceAsync(1, items)).Code);
        Assert.Equal("product_not_found", (await phone.PlaceAsync(50, [new PickupItem(other.ProductId, [])])).Code);
        Assert.Equal("options_invalid", (await phone.PlaceAsync(50, [new PickupItem(store.ProductId, [other.OptionId])])).Code);
        Assert.Equal("order_empty", (await phone.PlaceAsync(0, [])).Code);
        Assert.Equal("invalid_payload", (await phone.PlaceAsync(1050, [.. Enumerable.Repeat(items[1], 21)])).Code);
        Assert.Equal("name_missing", (await phone.PlaceAsync(110, items, name: "  ")).Code);
        Assert.Equal("invalid_payload", (await phone.PlaceAsync(110, items, name: new string('a', 41))).Code);

        await store.EditAsync(async db => (await db.Set<Product>().SingleAsync(Token)).Available = false);
        Assert.Equal("product_sold_out", (await phone.PlaceAsync(110, items)).Code);
        await store.EditAsync(async db => (await db.Set<Product>().SingleAsync(Token)).Available = true);
        Assert.NotNull((await phone.PlaceAsync(110, items)).Token);
    }

    [Fact]
    public async Task Se_puede_arrepentir_mientras_no_le_contesten()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var token = await PlaceAsync(phone, store);
        var orderId = await PickupIdAsync(store);
        Assert.Null(await phone.CancelAsync(token));
        Assert.Null(await phone.CancelAsync(token));
        Assert.Equal(PickupStatus.Cancelled, (await phone.OpenPickupAsync(token)).Status);
        Assert.Equal("pickup_cancelled", await store.Counter.TryAsync(store.CashierId, "pickup.accept", Accept(orderId), api.Clock.GetUtcNow()));

        var next = await PlaceAsync(phone, store);
        await AcceptAsync(store, await PickupIdAsync(store));
        Assert.Equal("pickup_resolved", await phone.CancelAsync(next));

        // Uno del mostrador no se cancela desde el celular.
        var (sold, _) = await store.SellAsync(9);
        Assert.Equal("pickup_not_found", await phone.CancelAsync(await store.TokenOfAsync(sold)));
    }

    [Fact]
    public async Task Dos_mostradores_a_la_vez_no_lo_aceptan_dos_veces()
    {
        using var store = await OpenAsync();
        using var second = await store.LinkAsync(DeviceRole.Counter, store.CashierId);
        using var phone = new TestPhone(api, store.Shop.Slug);
        await PlaceAsync(phone, store);
        var orderId = await PickupIdAsync(store);
        var answers = await Task.WhenAll(
            store.Counter.TryAsync(store.CashierId, "pickup.accept", Accept(orderId), api.Clock.GetUtcNow()),
            second.TryAsync(store.CashierId, "pickup.accept", Accept(orderId), api.Clock.GetUtcNow()));
        Assert.Equal([null, "pickup_resolved"], answers.Order());
        Assert.Equal(1, await store.QueryAsync(db => db.Set<CustomerOrder>().CountAsync(Token)));
    }

    [Fact]
    public async Task Toma_el_siguiente_numero_si_ya_se_uso()
    {
        using var store = await OpenAsync();
        await store.SellAsync(folio: 1);
        using var phone = new TestPhone(api, store.Shop.Slug);
        var token = await PlaceAsync(phone, store);
        await AcceptAsync(store, await PickupIdAsync(store), folio: 1);
        Assert.Equal(2, (await phone.OpenOrderAsync(token)).Folio);
    }

    [Fact]
    public async Task Al_cortar_la_caja_se_le_dice_que_ya_cerraron()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var token = await PlaceAsync(phone, store);
        await store.Counter.ApplyAsync(
            store.CashierId, "day.close",
            new { salesDayId = store.DayId, countedCash = 500, countedCard = 0, countedTransfer = 0, leftForNext = 500 }, api.Clock.GetUtcNow());
        var page = await phone.OpenPickupAsync(token);
        Assert.Equal((PickupStatus.Rejected, "La tienda ya cerró"), (page.Status, page.RejectReason));
    }

    [Fact]
    public async Task Una_tienda_nunca_ve_lo_que_le_piden_a_otra()
    {
        using var store = await OpenAsync();
        using var other = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        using var wrong = new TestPhone(api, other.Shop.Slug);
        var token = await PlaceAsync(phone, store);
        var orderId = await PickupIdAsync(store);

        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, wrong.Http.GetAsync(wrong.AddressOf(token), Token));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, wrong.Http.PostAsync(wrong.AddressOf(token, "/cancel"), null, Token));
        Assert.Empty((await other.Counter.StateAsync())["pickups"]!.AsArray());
        Assert.Equal("pickup_not_found", await other.Counter.TryAsync(other.CashierId, "pickup.accept", Accept(orderId), api.Clock.GetUtcNow()));
        Assert.Equal(
            "pickup_not_found", await other.Counter.TryAsync(other.CashierId, "pickup.reject", new { orderId, reason = "No" }, api.Clock.GetUtcNow()));
        Assert.Equal(PickupStatus.Pending, (await phone.OpenPickupAsync(token)).Status);
    }

    [Fact]
    public async Task El_icono_del_celular_abre_lo_ultimo_que_pidio()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        var token = await PlaceAsync(phone, store);
        var latest = $"/api/public/{store.Shop.Slug}/latest";
        Assert.Equal(token, (await ApiHost.ReadAsync<LatestOrder>(phone.Http.GetAsync(latest, Token))).Token);
        await AcceptAsync(store, await PickupIdAsync(store));
        Assert.Equal(token, (await ApiHost.ReadAsync<LatestOrder>(phone.Http.GetAsync(latest, Token))).Token);
    }

    [Fact]
    public async Task Los_avisos_solo_le_llegan_a_quien_lo_pidio_y_puede_quitarlos()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        using var friend = new TestPhone(api, store.Shop.Slug);
        var token = await PlaceAsync(phone, store);
        await phone.SubscribeAsync(token);
        friend.Push.ServerKey = (await friend.OpenAsync(token)).Store.PushKey;
        await ApiHost.ExpectAsync(HttpStatusCode.Conflict, friend.Http.PostAsJsonAsync(friend.AddressOf(token, "/push"), friend.Push.Request, Token));

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, phone.Http.DeleteAsync(phone.AddressOf(token, "/push"), Token));
        await AcceptAsync(store, await PickupIdAsync(store));
        Assert.Equal(OrderStatus.Open, (await phone.OpenOrderAsync(token)).Status);
        Assert.Equal(0, phone.Push.Attempts);
        Assert.Equal((1, 0), await store.QueryAsync(async db => (
            await db.Set<Visitor>().CountAsync(Token), await db.Set<OrderFollower>().CountAsync(Token))));
    }

    [Fact]
    public async Task A_los_noventa_dias_se_olvida_quien_lo_pidio()
    {
        using var store = await OpenAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        await PlaceAsync(phone, store);
        await AcceptAsync(store, await PickupIdAsync(store));
        var (recent, old) = (DateTimeOffset.UtcNow.AddDays(-3), DateTimeOffset.UtcNow.AddDays(-91));

        // Si una tienda nunca hace su corte, el teléfono tampoco se queda.
        await store.QueryAsync(db => db.Set<PickupRequest>().ExecuteUpdateAsync(set => set.SetProperty(pickup => pickup.CreatedAt, recent), Token));
        await api.Services.GetRequiredService<CustomerCleanup>().CleanAsync(Token);
        Assert.Null(await store.QueryAsync(db => db.Set<PickupRequest>().Select(pickup => pickup.Phone).SingleAsync(Token)));
        await store.QueryAsync(async db =>
        {
            await db.Set<Visitor>().ExecuteUpdateAsync(set => set.SetProperty(visitor => visitor.LastSeenAt, old), Token);
            return await db.Set<PickupRequest>().ExecuteUpdateAsync(set => set.SetProperty(pickup => pickup.CreatedAt, old), Token);
        });
        await api.Services.GetRequiredService<CustomerCleanup>().CleanAsync(Token);
        Assert.Equal((0, 0, 1), await store.QueryAsync(async db => (
            await db.Set<Visitor>().CountAsync(Token),
            await db.Set<PickupRequest>().CountAsync(Token),
            await db.Set<CustomerOrder>().CountAsync(Token))));
    }

    [Fact]
    public async Task Con_veinte_sin_contestar_ya_no_se_reciben_mas()
    {
        using var store = await OpenAsync();
        await store.EditAsync(db =>
        {
            var now = api.Clock.GetUtcNow();
            db.AddRange(Enumerable.Range(0, 20).Select(_ => new PickupRequest
            {
                SalesDayId = store.DayId,
                PublicToken = Rules.ScenarioShop.NewPublicToken(),
                PhoneHash = ApiHost.Unique("telefono"),
                Items = [],
                CreatedAt = now,
                ExpiresAt = now.AddMinutes(5),
            }));
            return Task.CompletedTask;
        });
        using var phone = new TestPhone(api, store.Shop.Slug);
        Assert.Equal("pickups_full", (await phone.PlaceAsync(50, [new PickupItem(store.ProductId, [])])).Code);
    }

    /// <summary>Una tienda que ya vende de verdad, aparece en Antojo Listo y recibe pedidos.</summary>
    private async Task<TestStore> OpenAsync(bool sellsNow = true)
    {
        var store = await TestStore.CreateAsync(api, open: false, name: "Elotes Luna");
        await store.EditAsync(db =>
        {
            db.Add(new ProductOptionGroup { ProductId = store.ProductId, OptionGroupId = store.OptionGroupId });
            return Task.CompletedTask;
        });
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.PostAsync("/api/admin/plan/start", null, Token));
        await SaveAsync(store);
        if (sellsNow)
        {
            await store.Counter.ApplyAsync(store.CashierId, "day.open", new { salesDayId = store.DayId, openingCash = 500 }, api.Clock.GetUtcNow());
        }

        await store.Counter.PingAsync();
        return store;
    }

    private static Task<StorefrontView> SaveAsync(TestStore store, bool listed = true, bool takesOrders = true) =>
        ApiHost.ReadAsync<StorefrontView>(store.Owner.PutAsJsonAsync(
            "/api/admin/storefront",
            new StorefrontData(listed, "Hidalgo 120, Centro", "Tamaulipas", "Mante", 22.74m, -98.97m, null, TakesOrders: takesOrders),
            Token));

    private static async Task<string> PlaceAsync(TestPhone phone, TestStore store, bool withExtra = false)
    {
        var (token, code) = await phone.PlaceAsync(withExtra ? 60 : 50, [new PickupItem(store.ProductId, withExtra ? [store.OptionId] : [])]);
        Assert.Null(code);
        return token!;
    }

    private static Task<Guid> PickupIdAsync(TestStore store) => store.QueryAsync(
        db => db.Set<PickupRequest>().Where(pickup => pickup.Status == PickupStatus.Pending).Select(pickup => pickup.Id).SingleAsync(Token));

    private static object Accept(Guid orderId, int minutes = 15, int folio = 1) => new { orderId, folio, minutes };

    private Task AcceptAsync(TestStore store, Guid orderId, int minutes = 15, int folio = 1) =>
        store.Counter.ApplyAsync(store.CashierId, "pickup.accept", Accept(orderId, minutes, folio), api.Clock.GetUtcNow());

    private Task ExpireAsync(TestStore store) =>
        api.Services.GetRequiredService<PickupWatch>().ExpireDueAsync(store.Shop.BusinessId, Token);

    private static Task<List<BlockedCustomer>> ReadBlockedAsync(TestStore store) =>
        ApiHost.ReadAsync<List<BlockedCustomer>>(store.Owner.GetAsync("/api/admin/storefront/blocked", Token));

    private static Task<StorePage> ReadStoreAsync(TestPhone phone, TestStore store) =>
        ApiHost.ReadAsync<StorePage>(phone.Http.GetAsync($"/api/public/{store.Shop.Slug}/store", Token));

    private static async Task<Infrastructure.Push.PushMessage> WaitForPushAsync(TestPhone phone, int count)
    {
        for (var tries = 0; tries < 100 && phone.Push.Received.Count < count; tries++)
        {
            await Task.Delay(50, Token);
        }

        Assert.Equal(count, phone.Push.Received.Count);
        return phone.Push.Received.Last().Message;
    }
}
