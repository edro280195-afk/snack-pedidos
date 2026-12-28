using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Commands;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Sync;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Commands;

/// <summary>Lo que los casos compartidos no cubren: lotes, contenido mal hecho, personas y horas.</summary>
public sealed class CommandTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Un_cambio_malo_no_detiene_al_resto_del_lote()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var before = (await store.Counter.PingAsync()).Revision;
        var usedItem = Guid.CreateVersion7();
        var result = await store.Counter.SendAsync(
            TestTablet.Command(store.CashierId, "day.open", new { salesDayId = store.DayId, openingCash = 100 }),
            TestTablet.Command(store.CashierId, "order.inventado", new { }),
            TestTablet.Command(store.CashierId, "order.create", store.NewOrder(Guid.CreateVersion7(), 1, usedItem)),
            TestTablet.Command(store.CashierId, "order.create", store.NewOrder(Guid.CreateVersion7(), 2, usedItem)),
            TestTablet.Command(store.CashierId, "order.create", store.NewOrder(Guid.CreateVersion7(), 2)));

        Assert.Equal([null, "unknown_command", null, "could_not_save", null], result.Results.Select(line => line.Code));
        Assert.Equal([before + 1, null, before + 2, null, before + 3], result.Results.Select(line => line.Revision));
        Assert.Equal(before + 3, result.Revision);

        var orders = (await store.Counter.StateAsync())["orders"]!.AsArray();
        Assert.Equal([1, 2], orders.Select(order => order!["folio"]!.GetValue<int>()));
        Assert.All(orders, order => Assert.Single(order!["items"]!.AsArray()));
    }

    [Fact]
    public async Task El_contenido_incompleto_o_mal_escrito_se_rechaza()
    {
        using var store = await TestStore.CreateAsync(api);
        var (orderId, itemId) = await store.SellAsync();
        var before = (await store.Counter.PingAsync()).Revision;
        var good = JsonSerializer.SerializeToNode(store.NewOrder(Guid.CreateVersion7(), 2), ApiHost.Json)!.AsObject();
        JsonNode? With(Action<JsonObject> change)
        {
            var copy = good.DeepClone().AsObject();
            change(copy);
            return copy;
        }

        (string Type, JsonNode? Payload)[] cases =
        [
            ("order.create", null),
            ("order.create", new JsonArray()),
            ("order.create", With(order => order.Remove("salesDayId"))),
            ("order.create", With(order => order["items"] = null)),
            ("order.create", With(order => order["items"]!.AsArray().Add(null))),
            ("order.create", With(order => order["items"]!.AsArray().Add(order["items"]![0]!.DeepClone()))),
            ("order.create", With(order => order["orderId"] = Guid.Empty.ToString())),
            ("order.create", With(order => order["folio"] = 0)),
            ("order.create", With(order => order["publicToken"] = "corto")),
            ("order.create", With(order => order["customerName"] = new string('a', 500))),
            ("payment.add", Json(new { orderId, paymentId = Guid.CreateVersion7(), kind = 0, method = "cash", amount = 50 })),
            ("payment.add", Json(new { orderId, paymentId = Guid.CreateVersion7(), kind = "payment", method = "bitcoin", amount = 50 })),
            ("payment.add", Json(new { orderId, paymentId = Guid.CreateVersion7(), kind = "payment", method = "cash", amount = "50" })),
            ("payment.add", JsonNode.Parse($$"""{"orderId":"{{orderId}}","paymentId":"{{Guid.CreateVersion7()}}","kind":"payment","method":"cash","amount":1e40}""")),
            ("item.setDone", Json(new { orderId, itemId })),
            ("order.cancel", Json(new { orderId, reason = new string('a', 500) })),
        ];
        foreach (var (type, payload) in cases)
        {
            var command = TestTablet.Command(store.CashierId, type, new { }) with
            {
                Payload = JsonSerializer.SerializeToElement(payload),
            };
            var result = Assert.Single((await store.Counter.SendAsync(command)).Results);
            Assert.True(result.Code == "invalid_payload", $"{type} {payload?.ToJsonString()}: {result.Code ?? "se aplicó"}");
        }

        Assert.Equal(before, (await store.Counter.PingAsync()).Revision);
    }

    [Theory]
    [InlineData("""{"commands":[]}""")]
    [InlineData("""{"commands":[null]}""")]
    [InlineData("""{"commands":null}""")]
    [InlineData("""{}""")]
    [InlineData("""{"commands":[{"commandId":"00000000-0000-0000-0000-000000000000","type":"day.open","staffMemberId":"019b0000-0000-7000-8000-000000000001","occurredAt":"2026-12-26T00:00:00Z","payload":{}}]}""")]
    [InlineData("""{"commands":[{"type":"day.open"}]}""")]
    public async Task Un_lote_mal_formado_no_se_procesa(string body)
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        using var content = new StringContent(body, Encoding.UTF8, "application/json");
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, store.Counter.Http.PostAsync("/api/device/commands", content, Token));
    }

    [Fact]
    public async Task Un_lote_admite_cien_cambios_y_no_mas()
    {
        using var store = await TestStore.CreateAsync(api);
        CommandEnvelope[] Orders(int count) =>
            [.. Enumerable.Range(1, count).Select(folio => TestTablet.Command(store.CashierId, "order.create", store.NewOrder(Guid.CreateVersion7(), folio)))];

        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, store.Counter.PostAsync(Orders(101)));
        Assert.All((await store.Counter.SendAsync(Orders(100))).Results, result => Assert.Equal(CommandStatus.Applied, result.Status));
    }

    [Fact]
    public async Task Cada_cambio_sube_una_revision_y_deja_su_historial()
    {
        using var store = await TestStore.CreateAsync(api);
        var before = (await store.Counter.PingAsync()).Revision;
        var (orderId, itemId) = await store.SellAsync(paid: 50);
        await store.Counter.ApplyAsync(store.CashierId, "item.setDone", new { orderId, itemId, done = true });
        await store.Counter.ApplyAsync(store.CashierId, "order.deliver", new { orderId });
        await store.Counter.ApplyAsync(store.CashierId, "order.deliver", new { orderId });
        Assert.Equal("payment_not_found", await store.Counter.TryAsync(store.CashierId, "payment.verify", new { paymentId = orderId, received = true }));

        Assert.Equal(before + 4, (await store.Counter.PingAsync()).Revision);
        var events = await store.QueryAsync(db => db.Set<OrderEvent>().OrderBy(entry => entry.CreatedAt).ToListAsync(Token));
        Assert.Equal(
            ["1 producto por $50. Cobró $50 en efectivo", "Hizo Elotes de prueba grande", "Entregó el pedido"],
            events.Select(entry => entry.Summary));
        Assert.All(events, entry => Assert.Equal(store.CashierId, entry.StaffMemberId));

        // De los rechazos también queda constancia, con su motivo.
        var last = await store.QueryAsync(db => db.Set<ProcessedCommand>().OrderByDescending(entry => entry.Id).FirstAsync(Token));
        Assert.Contains("payment_not_found", last.Result, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Una_hora_adelantada_se_guarda_como_la_de_ahora()
    {
        using var store = await TestStore.CreateAsync(api);
        var orderId = Guid.CreateVersion7();
        await store.Counter.ApplyAsync(store.CashierId, "order.create", store.NewOrder(orderId), DateTimeOffset.UtcNow.AddDays(3));

        var order = await store.QueryAsync(db => db.Set<CustomerOrder>().SingleAsync(Token));
        Assert.InRange(order.CreatedAt, api.Clock.GetUtcNow().AddMinutes(-2), api.Clock.GetUtcNow());
    }

    [Fact]
    public async Task Nadie_devuelve_dinero_a_nombre_de_otra_persona()
    {
        using var store = await TestStore.CreateAsync(api);
        var manager = await ApiHost.HireWithPinAsync(store.Owner, StaffRole.Manager, "7351", "Luis");
        var (orderId, _) = await store.SellAsync(paid: 50);
        await store.Counter.ApplyAsync(store.CashierId, "order.cancel", new { orderId, reason = "Se fue" });
        object Refund() => new { orderId, paymentId = Guid.CreateVersion7(), kind = "refund", method = "cash", amount = 25 };

        Assert.Equal("not_allowed", await store.Counter.TryAsync(store.CashierId, "payment.add", Refund()));
        Assert.Equal("not_allowed", await store.Counter.TryAsync(manager, "payment.add", Refund()));

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(store.Counter.Http, manager, "7351"));
        await store.Counter.ApplyAsync(manager, "payment.add", Refund(), api.Clock.GetUtcNow());
    }

    [Fact]
    public async Task El_permiso_del_dueno_para_devolver_vale_para_la_cajera()
    {
        using var store = await TestStore.CreateAsync(api);
        var (orderId, _) = await store.SellAsync(paid: 50);
        await store.Counter.ApplyAsync(store.CashierId, "order.cancel", new { orderId, reason = "Se fue" });
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, store.Owner.PutAsJsonAsync("/api/admin/settings", new BusinessSettings("Elotes", true, true, true, true), Token));

        await store.Counter.ApplyAsync(
            store.CashierId, "payment.add", new { orderId, paymentId = Guid.CreateVersion7(), kind = "refund", method = "cash", amount = 50 });
    }

    [Fact]
    public async Task Lo_que_alguien_hizo_antes_de_salir_llega_aunque_ya_no_trabaje_ahi()
    {
        using var store = await TestStore.CreateAsync(api);
        var whileWorking = api.Clock.GetUtcNow();
        api.Clock.Advance(TimeSpan.FromMinutes(30));
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent,
            store.Owner.PutAsJsonAsync($"/api/admin/staff/{store.CashierId}", new UpdateStaffRequest("Caro", StaffRole.Cashier, false), ApiHost.Json, Token));
        api.Clock.Advance(TimeSpan.FromMinutes(30));

        await store.Counter.ApplyAsync(store.CashierId, "order.create", store.NewOrder(Guid.CreateVersion7()), whileWorking);
        Assert.Equal(
            "person_not_found",
            await store.Counter.TryAsync(store.CashierId, "order.create", store.NewOrder(Guid.CreateVersion7(), 2), api.Clock.GetUtcNow()));
    }

    [Fact]
    public async Task Una_devolucion_sin_internet_vale_aunque_la_persona_ya_haya_vuelto_a_entrar()
    {
        using var store = await TestStore.CreateAsync(api);
        var (orderId, _) = await store.SellAsync(paid: 50);
        await store.Counter.ApplyAsync(store.CashierId, "order.cancel", new { orderId, reason = "Se fue" });
        var manager = await ApiHost.HireWithPinAsync(store.Owner, StaffRole.Manager, "7351", "Luis");
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(store.Counter.Http, manager, "7351"));
        api.Clock.Advance(TimeSpan.FromMinutes(10));
        var refundedAt = api.Clock.GetUtcNow();
        api.Clock.Advance(TimeSpan.FromMinutes(10));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Counter.Http.PostAsync("/api/auth/logout", null, Token));
        api.Clock.Advance(TimeSpan.FromHours(20));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(store.Counter.Http, manager, "7351"));

        await store.Counter.ApplyAsync(
            manager, "payment.add", new { orderId, paymentId = Guid.CreateVersion7(), kind = "refund", method = "cash", amount = 50 }, refundedAt);
    }

    [Fact]
    public async Task Solo_quien_entro_registra_su_hora()
    {
        using var store = await TestStore.CreateAsync(api);
        var friend = await ApiHost.HireWithPinAsync(store.Owner, StaffRole.Kitchen, "7351", "Memo");
        object Mark() => new { attendanceId = Guid.CreateVersion7(), kind = "in" };

        Assert.Equal("sign_in_required", await store.Counter.TryAsync(friend, "attendance.mark", Mark()));
        await store.Counter.ApplyAsync(store.CashierId, "attendance.mark", Mark());
    }

    private static JsonNode? Json(object payload) => JsonSerializer.SerializeToNode(payload, ApiHost.Json);
}
