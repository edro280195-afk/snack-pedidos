using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SnackPedidos.Api.Customers;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Customers;

/// <summary>"¡Antojo listo!": a quien lo pidió, una vez, y solo de su tienda.</summary>
public sealed class NoticeTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>Sin adelantar el reloj ni llamar a nada: tal como pasa en la tienda.</summary>
    [Fact]
    public async Task Llega_solo_una_vez_y_en_menos_de_veinte_segundos()
    {
        using var store = await TestStore.CreateAsync(api, name: "Elotes Luna");
        var (order, phone) = await FollowAsync(store, 45);
        using (phone)
        {
            var finished = DateTimeOffset.UtcNow;
            await store.FinishAsync(order.Id, order.ItemId);
            await WaitForAsync(phone, 1, TimeSpan.FromSeconds(20));

            var push = Assert.Single(phone.Push.Received);
            Assert.InRange(push.At - finished, TimeSpan.FromSeconds(9), TimeSpan.FromSeconds(20));
            Assert.Equal("¡Antojo listo!", push.Message.Title);
            Assert.Equal("Tu pedido 45 te espera en Elotes Luna.", push.Message.Body);
            Assert.Equal($"/{store.Shop.Slug}/p/{order.Token}", push.Message.Path);
            Assert.InRange(push.Ttl, 1100, 1200);

            // El celular lo recibe un instante antes de que el servidor lo anote. Sin esperarlo, un minuto después parecería sin mandar.
            await WaitForSentAsync(store, TimeSpan.FromSeconds(10));
            await SendDueAsync(store, TimeSpan.FromMinutes(1));
            Assert.Single(phone.Push.Received);
            Assert.Equal(1, phone.Push.Attempts);
        }
    }

    [Fact]
    public async Task Sale_aunque_el_temporizador_despierte_antes_de_tiempo()
    {
        using var store = await TestStore.CreateAsync(api);
        var (order, phone) = await FollowAsync(store);
        using (phone)
        {
            await store.FinishAsync(order.Id, order.ItemId);
            var due = await store.QueryAsync(
                db => db.Set<Notice>().Select(notice => notice.SendAfter).SingleAsync(Token));
            api.Clock.WakesEarlyBy = TimeSpan.FromMilliseconds(300);
            try
            {
                api.Clock.Advance(TimeSpan.FromSeconds(9));
                api.Services.GetRequiredService<NoticeSender>().Schedule(store.Shop.BusinessId, due);
                await WaitForAsync(phone, 1, TimeSpan.FromSeconds(5));
            }
            finally
            {
                api.Clock.WakesEarlyBy = TimeSpan.Zero;
            }

            Assert.Single(phone.Push.Received);
        }
    }

    [Fact]
    public async Task Deshacer_antes_de_diez_segundos_lo_evita()
    {
        using var store = await TestStore.CreateAsync(api);
        var (order, phone) = await FollowAsync(store);
        using (phone)
        {
            await store.FinishAsync(order.Id, order.ItemId);
            await SendDueAsync(store, TimeSpan.FromSeconds(9));
            await store.FinishAsync(order.Id, order.ItemId, done: false);
            await SendDueAsync(store, TimeSpan.FromMinutes(1));
            Assert.Equal(0, phone.Push.Attempts);

            // Cuando de verdad queda listo, sí avisa.
            await store.FinishAsync(order.Id, order.ItemId);
            await SendDueAsync(store);
            Assert.Single(phone.Push.Received);
        }
    }

    [Fact]
    public async Task Si_ya_lo_recogio_no_avisa()
    {
        using var store = await TestStore.CreateAsync(api);
        var (order, phone) = await FollowAsync(store);
        using (phone)
        {
            await store.FinishAsync(order.Id, order.ItemId);
            await store.Counter.ApplyAsync(
                store.CashierId, "payment.add",
                new { orderId = order.Id, paymentId = Guid.CreateVersion7(), kind = "payment", method = "cash", amount = 50 }, api.Clock.GetUtcNow());
            await store.Counter.ApplyAsync(store.CashierId, "order.deliver", new { orderId = order.Id }, api.Clock.GetUtcNow());
            await SendDueAsync(store);
            Assert.Equal(0, phone.Push.Attempts);
        }
    }

    [Fact]
    public async Task Maximo_dos_avisos_por_pedido()
    {
        using var store = await TestStore.CreateAsync(api);
        var (order, phone) = await FollowAsync(store);
        using (phone)
        {
            for (var round = 0; round < 3; round++)
            {
                await store.FinishAsync(order.Id, order.ItemId);
                await SendDueAsync(store);
                await store.FinishAsync(order.Id, order.ItemId, done: false);
            }

            Assert.Equal(2, phone.Push.Received.Count);
        }
    }

    /// <summary>La misma persona, el mismo navegador y dos tiendas.</summary>
    [Fact]
    public async Task La_misma_persona_en_dos_tiendas_recibe_solo_lo_de_cada_una()
    {
        using var moon = await TestStore.CreateAsync(api, name: "Elotes Luna");
        using var sun = await TestStore.CreateAsync(api, name: "Antojos Sol");
        var cookies = new CookieContainer();
        var (moonOrder, moonPhone) = await FollowAsync(moon, 1, cookies);
        var (sunOrder, sunPhone) = await FollowAsync(sun, 2, cookies);
        using (moonPhone)
        using (sunPhone)
        {
            // El navegador ni siquiera manda la identidad de una tienda a la otra.
            var (moonCookie, sunCookie) = (CookieOf(cookies, moon), CookieOf(cookies, sun));
            Assert.NotEqual(moonCookie, sunCookie);
            var visitors = await sun.QueryAsync(db => db.Set<Visitor>().IgnoreQueryFilters().CountAsync(Token));
            Assert.Equal(1, visitors);

            await moon.FinishAsync(moonOrder.Id, moonOrder.ItemId);
            await SendDueAsync(moon);
            await SendDueAsync(sun);
            Assert.Contains("Elotes Luna", Assert.Single(moonPhone.Push.Received).Message.Body, StringComparison.Ordinal);
            Assert.Empty(sunPhone.Push.Received);

            await sun.FinishAsync(sunOrder.Id, sunOrder.ItemId);
            await SendDueAsync(sun);
            await SendDueAsync(moon);
            var push = Assert.Single(sunPhone.Push.Received);
            Assert.Contains("Antojos Sol", push.Message.Body, StringComparison.Ordinal);
            Assert.StartsWith($"/{sun.Shop.Slug}/", push.Message.Path, StringComparison.Ordinal);
            Assert.Single(moonPhone.Push.Received);
        }
    }

    [Fact]
    public async Task La_base_rechaza_un_aviso_de_una_tienda_para_un_cliente_de_otra()
    {
        using var mine = await TestStore.CreateAsync(api);
        using var theirs = await TestStore.CreateAsync(api);
        var (order, _) = await mine.SellAsync();
        var (_, phone) = await FollowAsync(theirs);
        using (phone)
        {
            var subscriptionId = await theirs.QueryAsync(db => db.Set<PushSubscription>().Select(entity => entity.Id).SingleAsync(Token));
            var visitorId = await theirs.QueryAsync(db => db.Set<Visitor>().Select(entity => entity.Id).SingleAsync(Token));
            await Assert.ThrowsAsync<DbUpdateException>(() => mine.EditAsync(db => Task.FromResult(db.Add(new Notice
            {
                OrderId = order,
                PushSubscriptionId = subscriptionId,
                Status = NoticeStatus.Queued,
                SendAfter = api.Clock.GetUtcNow(),
            }))));
            await Assert.ThrowsAsync<DbUpdateException>(() => mine.EditAsync(
                db => Task.FromResult(db.Add(new OrderFollower { OrderId = order, VisitorId = visitorId }))));
        }
    }

    [Fact]
    public async Task Si_falla_lo_intenta_tres_veces_y_luego_le_dice_al_mostrador()
    {
        using var store = await TestStore.CreateAsync(api);
        var (order, phone) = await FollowAsync(store);
        using (phone)
        {
            Fail(phone, HttpStatusCode.ServiceUnavailable, 3);
            await store.FinishAsync(order.Id, order.ItemId);
            await SendDueAsync(store);
            Assert.False(await NoticeFailedAsync(store));
            await SendDueAsync(store);
            Assert.False(await NoticeFailedAsync(store));

            var before = (await store.Counter.PingAsync()).Revision;
            await SendDueAsync(store);
            Assert.Equal((3, 0), (phone.Push.Attempts, phone.Push.Received.Count));

            // Le llega como un cambio más, sin que nadie recargue.
            var changed = Assert.Single((await store.Counter.StateAsync($"changes?since={before}"))["orders"]!.AsArray())!;
            Assert.True(changed["noticeFailed"]!.GetValue<bool>());
            await SendDueAsync(store, TimeSpan.FromMinutes(5));
            Assert.Equal(3, phone.Push.Attempts);
        }
    }

    [Fact]
    public async Task Un_tropiezo_no_impide_que_llegue()
    {
        using var store = await TestStore.CreateAsync(api);
        var (order, phone) = await FollowAsync(store);
        using (phone)
        {
            Fail(phone, HttpStatusCode.TooManyRequests, 1);
            await store.FinishAsync(order.Id, order.ItemId);
            await SendDueAsync(store);
            Assert.Empty(phone.Push.Received);
            await SendDueAsync(store);
            Assert.Single(phone.Push.Received);
            Assert.False(await NoticeFailedAsync(store));
        }
    }

    [Fact]
    public async Task A_quien_quito_el_permiso_no_se_le_insiste()
    {
        using var store = await TestStore.CreateAsync(api);
        var (order, phone) = await FollowAsync(store);
        using (phone)
        {
            Fail(phone, HttpStatusCode.Gone, 1);
            await store.FinishAsync(order.Id, order.ItemId);
            await SendDueAsync(store);
            await SendDueAsync(store);
            Assert.Equal(1, phone.Push.Attempts);
            Assert.True(await NoticeFailedAsync(store));
            Assert.False((await phone.OpenAsync(await store.TokenOfAsync((await store.SellAsync(2)).OrderId))).Notices);
        }
    }

    [Fact]
    public async Task Despues_de_veinte_minutos_ya_no_se_manda()
    {
        using var store = await TestStore.CreateAsync(api);
        var (order, phone) = await FollowAsync(store);
        using (phone)
        {
            await store.FinishAsync(order.Id, order.ItemId);
            await SendDueAsync(store, TimeSpan.FromMinutes(21));
            Assert.Equal(0, phone.Push.Attempts);
            Assert.True(await NoticeFailedAsync(store));

            // Lo que se marcó sin internet y llegó tarde tampoco avisa.
            var (late, item) = await store.SellAsync(2);
            await phone.OpenAsync(await store.TokenOfAsync(late));
            await store.Counter.ApplyAsync(
                store.CashierId, "item.setDone", new { orderId = late, itemId = item, done = true }, api.Clock.GetUtcNow() - TimeSpan.FromMinutes(21));
            await SendDueAsync(store);
            Assert.Equal(0, phone.Push.Attempts);
        }
    }

    [Fact]
    public async Task En_su_siguiente_pedido_no_tiene_que_volver_a_pedirlo()
    {
        using var store = await TestStore.CreateAsync(api);
        var (_, phone) = await FollowAsync(store);
        using (phone)
        {
            var (orderId, itemId) = await store.SellAsync(2);
            Assert.True((await phone.OpenAsync(await store.TokenOfAsync(orderId))).Notices);
            await store.FinishAsync(orderId, itemId);
            await SendDueAsync(store);
            Assert.Single(phone.Push.Received);

            // "Ya no avisarme" vale para toda la tienda y no deja nada de ese celular.
            var (next, nextItem) = await store.SellAsync(3);
            var token = await store.TokenOfAsync(next);
            await phone.OpenAsync(token);
            await ApiHost.ExpectAsync(HttpStatusCode.NoContent, phone.Http.DeleteAsync(phone.AddressOf(token, "/push"), Token));
            Assert.Equal(0, await store.QueryAsync(async db =>
                await db.Set<Visitor>().CountAsync(Token) + await db.Set<PushSubscription>().CountAsync(Token)
                + await db.Set<OrderFollower>().CountAsync(Token) + await db.Set<Notice>().CountAsync(Token)));
            Assert.False((await phone.OpenAsync(token)).Notices);
            await store.FinishAsync(next, nextItem);
            await SendDueAsync(store);
            Assert.Single(phone.Push.Received);
        }
    }

    [Fact]
    public async Task Olvidar_un_celular_no_toca_a_los_demas()
    {
        using var store = await TestStore.CreateAsync(api);
        using var other = await TestStore.CreateAsync(api);
        var (order, phone) = await FollowAsync(store);
        var (_, neighbor) = await FollowAsync(store, 2);
        var (_, elsewhere) = await FollowAsync(other);
        using (phone)
        using (neighbor)
        using (elsewhere)
        {
            await ApiHost.ExpectAsync(HttpStatusCode.NoContent, phone.Http.DeleteAsync(phone.AddressOf(order.Token, "/push"), Token));
            Assert.Equal(1, await store.QueryAsync(db => db.Set<Visitor>().CountAsync(Token)));
            Assert.Equal(1, await other.QueryAsync(db => db.Set<Visitor>().CountAsync(Token)));
        }
    }

    [Fact]
    public async Task Mirar_el_pedido_no_deja_rastro()
    {
        using var store = await TestStore.CreateAsync(api);
        var token = await store.TokenOfAsync((await store.SellAsync()).OrderId);
        var cookies = new CookieContainer();
        using var phone = new TestPhone(api, store.Shop.Slug, cookies);
        await phone.OpenAsync(token);

        Assert.Empty(cookies.GetAllCookies());
        Assert.Equal(0, await store.QueryAsync(db => db.Set<Visitor>().CountAsync(Token)));
    }

    [Fact]
    public async Task No_acepta_direcciones_que_no_reparten_avisos()
    {
        using var store = await TestStore.CreateAsync(api);
        var token = await store.TokenOfAsync((await store.SellAsync()).OrderId);
        using var phone = new TestPhone(api, store.Shop.Slug);
        var request = phone.Push.Request with { Endpoint = "https://127.0.0.1/interno" };
        Assert.Equal("browser_not_supported", await ApiHost.ExpectAsync(
            HttpStatusCode.BadRequest, phone.Http.PostAsJsonAsync(phone.AddressOf(token, "/push"), request, Token)));
        Assert.Equal(0, await store.QueryAsync(db => db.Set<Visitor>().CountAsync(Token)));
    }

    /// <summary>En iPhone, el icono de inicio no comparte cookies con Safari: el código lleva la identidad una sola vez.</summary>
    [Fact]
    public async Task El_icono_de_inicio_es_la_misma_persona_que_safari()
    {
        using var store = await TestStore.CreateAsync(api);
        using var other = await TestStore.CreateAsync(api);
        var token = await store.TokenOfAsync((await store.SellAsync()).OrderId);
        using var safari = new TestPhone(api, store.Shop.Slug);
        var code = (await ApiHost.ReadAsync<InstallCode>(safari.Http.PostAsync(safari.AddressOf(token, "/install"), null, Token))).Code;

        // Ni en otra tienda, ni dos veces.
        using var icon = new TestPhone(api, store.Shop.Slug);
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, UseAsync(icon, other, code));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, UseAsync(icon, store, code));
        using var thief = new TestPhone(api, store.Shop.Slug);
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, UseAsync(thief, store, code));

        Assert.Equal(token, (await ApiHost.ReadAsync<LatestOrder>(icon.Http.GetAsync($"/api/public/{store.Shop.Slug}/latest", Token))).Token);
        await icon.SubscribeAsync(token);

        // El siguiente pedido se escanea en Safari y el aviso llega al icono.
        var (orderId, itemId) = await store.SellAsync(2);
        Assert.True((await safari.OpenAsync(await store.TokenOfAsync(orderId))).Notices);
        await store.FinishAsync(orderId, itemId);
        await SendDueAsync(store);
        Assert.Single(icon.Push.Received);
    }

    [Fact]
    public async Task El_codigo_del_icono_vence_en_una_hora()
    {
        using var store = await TestStore.CreateAsync(api);
        var token = await store.TokenOfAsync((await store.SellAsync()).OrderId);
        using var phone = new TestPhone(api, store.Shop.Slug);
        var code = (await ApiHost.ReadAsync<InstallCode>(phone.Http.PostAsync(phone.AddressOf(token, "/install"), null, Token))).Code;
        api.Clock.Advance(TimeSpan.FromMinutes(61));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, UseAsync(phone, store, code));
    }

    private static Task<HttpResponseMessage> UseAsync(TestPhone phone, TestStore store, string code) =>
        phone.Http.PostAsJsonAsync($"/api/public/{store.Shop.Slug}/visitor", new UseInstallCode(code), Token);

    private static string CookieOf(CookieContainer cookies, TestStore store) =>
        Assert.Single(cookies.GetCookies(new Uri(ApiHost.Address, $"/api/public/{store.Shop.Slug}/orders/x"))).Value;

    private static void Fail(TestPhone phone, HttpStatusCode status, int times)
    {
        for (var count = 0; count < times; count++)
        {
            phone.Push.Failures.Enqueue(status);
        }
    }

    private async Task<((Guid Id, Guid ItemId, string Token) Order, TestPhone Phone)> FollowAsync(
        TestStore store, int folio = 1, CookieContainer? cookies = null)
    {
        var (orderId, itemId) = await store.SellAsync(folio);
        var token = await store.TokenOfAsync(orderId);
        var phone = new TestPhone(api, store.Shop.Slug, cookies);
        await phone.SubscribeAsync(token);
        Assert.True((await phone.OpenAsync(token)).Notices);
        return ((orderId, itemId, token), phone);
    }

    /// <summary>Adelanta el reloj y envía lo que ya toca, sin esperar de verdad.</summary>
    private Task SendDueAsync(TestStore store, TimeSpan? wait = null)
    {
        api.Clock.Advance(wait ?? TimeSpan.FromSeconds(31));
        return api.Services.GetRequiredService<NoticeSender>().SendDueAsync(store.Shop.BusinessId, Token);
    }

    private static async Task<bool> NoticeFailedAsync(TestStore store) =>
        (await store.Counter.StateAsync())["orders"]!.AsArray().First()!["noticeFailed"]!.GetValue<bool>();

    private static async Task WaitForAsync(TestPhone phone, int count, TimeSpan patience)
    {
        var limit = DateTimeOffset.UtcNow + patience;
        while (phone.Push.Received.Count < count && DateTimeOffset.UtcNow < limit)
        {
            await Task.Delay(50, Token);
        }
    }

    private static async Task WaitForSentAsync(TestStore store, TimeSpan patience)
    {
        var limit = DateTimeOffset.UtcNow + patience;
        while (DateTimeOffset.UtcNow < limit
            && !await store.QueryAsync(db => db.Set<Notice>().AnyAsync(notice => notice.Status == NoticeStatus.Sent, Token)))
        {
            await Task.Delay(50, Token);
        }
    }
}
