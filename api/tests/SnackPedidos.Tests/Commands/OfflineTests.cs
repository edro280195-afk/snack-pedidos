using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Sync;
using SnackPedidos.Tests.Rules;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Commands;

/// <summary>Lo que llega tarde: ventas, cajas y cortes que se hicieron sin internet.</summary>
public sealed class OfflineTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task La_caja_del_segundo_mostrador_se_une_al_dia_del_primero()
    {
        using var store = await TestStore.CreateAsync(api);
        using var second = await store.LinkAsync(DeviceRole.Counter);
        var (theirDay, order) = (Guid.CreateVersion7(), Guid.CreateVersion7());

        // Todo lo que hizo sin internet llega junto, sin que nadie haya entrado con el servidor.
        var batch = new[]
        {
            TestTablet.Command(store.CashierId, "day.open", new { salesDayId = theirDay, openingCash = 200, offline = true }),
            TestTablet.Command(store.CashierId, "order.create", NewOrder(store, order, theirDay, 1, "B", paid: 50)),
            TestTablet.Command(store.CashierId, "cash.move", new { movementId = Guid.CreateVersion7(), kind = "out", reason = "Hielo", amount = 30 }),
        };
        Assert.All((await second.SendAsync(batch)).Results, result => Assert.Equal(CommandStatus.Applied, result.Status));
        Assert.All((await second.SendAsync(batch)).Results, result => Assert.Equal(CommandStatus.Duplicate, result.Status));

        var state = await store.Counter.StateAsync();
        Assert.Equal(store.DayId.ToString(), state["day"]!["id"]!.GetValue<string>());
        Assert.Equal(500, state["day"]!["openingCash"]!.GetValue<decimal>());
        Assert.Equal(
            [("in", "Caja chica de Mostrador 2", 200m), ("out", "Hielo", 30m)],
            state["day"]!["movements"]!.AsArray().Select(movement =>
                (movement!["kind"]!.GetValue<string>(), movement["reason"]!.GetValue<string>(), movement["amount"]!.GetValue<decimal>())));
        var sold = Assert.Single(state["orders"]!.AsArray())!;
        Assert.Equal(
            (store.DayId.ToString(), 1, "B"),
            (sold["salesDayId"]!.GetValue<string>(), sold["folio"]!.GetValue<int>(), sold["folioLetter"]!.GetValue<string>()));
        Assert.False(await store.QueryAsync(db => db.Set<CashMovement>().Where(movement => movement.Id == theirDay).Select(movement => movement.SignedIn).SingleAsync(Token)));
    }

    [Fact]
    public async Task Si_la_misma_tableta_abre_otra_vez_su_caja_no_se_cuenta_doble()
    {
        using var store = await TestStore.CreateAsync(api);
        await store.Counter.ApplyAsync(store.CashierId, "day.open", new { salesDayId = Guid.CreateVersion7(), openingCash = 500, offline = true });
        Assert.Empty((await store.Counter.StateAsync())["day"]!["movements"]!.AsArray());
    }

    [Fact]
    public async Task Una_venta_sin_dia_abierto_se_rechaza_y_se_puede_volver_a_enviar()
    {
        using var store = await TestStore.CreateAsync(api);
        await store.Counter.ApplyAsync(store.CashierId, "day.close", new
        {
            salesDayId = store.DayId,
            countedCash = 500,
            countedCard = 0,
            countedTransfer = 0,
            leftForNext = 0,
        });
        var order = store.NewOrder(Guid.CreateVersion7());
        Assert.Equal("day_not_open", await store.Counter.TryAsync(store.CashierId, "order.create", order));

        await store.Counter.ApplyAsync(store.CashierId, "day.open", new { salesDayId = Guid.CreateVersion7(), openingCash = 0 });
        await store.Counter.ApplyAsync(store.CashierId, "order.create", order);
    }

    [Theory]
    [InlineData("b")]
    [InlineData("O")]
    [InlineData("1")]
    [InlineData("ABCD")]
    [InlineData("")]
    public async Task Una_letra_que_no_existe_se_rechaza(string letter)
    {
        using var store = await TestStore.CreateAsync(api);
        Assert.Equal("invalid_payload", await store.Counter.TryAsync(
            store.CashierId, "order.create", NewOrder(store, Guid.CreateVersion7(), store.DayId, 1, letter)));
    }

    [Fact]
    public async Task Cada_mostrador_tiene_su_letra_y_la_deja_libre_al_desvincularse()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        using var second = await store.LinkAsync(DeviceRole.Counter);
        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen);
        Assert.Equal(("A", "B", null), (await LetterAsync(store.Counter), await LetterAsync(second), await LetterAsync(kitchen)));

        var device = (await ApiHost.MeAsync(store.Counter.Http)).Device!;
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.DeleteAsync($"/api/admin/devices/{device.Id}", Token));
        using var third = await store.LinkAsync(DeviceRole.Counter);
        Assert.Equal("A", await LetterAsync(third));
    }

    [Fact]
    public void Las_letras_no_se_acaban_ni_se_confunden_con_numeros()
    {
        var letters = CounterLetters.All.Take(700).ToList();
        Assert.Equal(["A", "B", "C"], letters.Take(3));
        Assert.Equal(["Z", "AA", "AB"], letters.Skip(23).Take(3));
        Assert.Equal(700, letters.Distinct().Count());
        Assert.All(letters, letter => Assert.True(CounterLetters.IsValid(letter)));
        Assert.DoesNotContain(letters, letter => letter.Contains('I') || letter.Contains('O'));
    }

    [Fact]
    public async Task El_mostrador_sabe_que_otros_hay_y_cuando_dieron_señal()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen);
        Assert.Empty((await store.Counter.PingAsync()).OtherCounters);

        using var second = await store.LinkAsync(DeviceRole.Counter);
        await second.PingAsync();
        var other = Assert.Single((await store.Counter.PingAsync()).OtherCounters);
        Assert.Equal("Mostrador 2", other.Name);
        Assert.True((api.Clock.GetUtcNow() - other.SeenAt).Duration() < TimeSpan.FromMinutes(1));
        Assert.Empty((await kitchen.PingAsync()).OtherCounters);
    }

    [Fact]
    public async Task Un_corte_de_internet_se_registra_una_sola_vez()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var now = api.Clock.GetUtcNow();
        var late = new ConnectivityReport(Guid.CreateVersion7(), now.AddMinutes(-20), now.AddMinutes(-5), 12);
        // Con el reloj adelantado, nada queda en el futuro.
        var ahead = new ConnectivityReport(Guid.CreateVersion7(), now.AddMinutes(-3), now.AddHours(2), 0);
        for (var time = 0; time < 2; time++)
        {
            await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ReportAsync(late, ahead));
        }

        var device = (await ApiHost.MeAsync(store.Counter.Http)).Device!;
        var saved = await store.QueryAsync(db => db.Set<ConnectivityEvent>().OrderBy(entry => entry.WentOfflineAt).ToListAsync(Token));
        Assert.Equal([12, 0], saved.Select(entry => entry.PendingCommands));
        Assert.All(saved, entry => Assert.Equal(device.Id, entry.DeviceId));
        Assert.True(saved[1].CameBackAt <= api.Clock.GetUtcNow());

        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, ReportAsync());
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, ReportAsync(late with { CameBackAt = now.AddHours(-1) }));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, ReportAsync(late with { PendingCommands = -1 }));

        Task<HttpResponseMessage> ReportAsync(params ConnectivityReport[] events) =>
            store.Counter.Http.PostAsJsonAsync("/api/device/connectivity", new ConnectivityRequest(events), ApiHost.Json, Token);
    }

    [Fact]
    public async Task El_sello_de_una_persona_cambia_con_su_pin()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var before = await StampAsync();
        Assert.Matches("^[0-9a-f]{16}$", before);
        Assert.Equal(before, await StampAsync());

        var revision = (await store.Counter.PingAsync()).Revision;
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, store.Owner.PutAsJsonAsync($"/api/admin/staff/{store.CashierId}/pin", new PinRequest("7351"), Token));
        Assert.NotEqual(before, await StampAsync());
        Assert.True((await store.Counter.PingAsync()).Revision > revision);

        // Quien cambia su propio PIN también lo avisa a las tabletas.
        revision = (await store.Counter.PingAsync()).Revision;
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.PutAsJsonAsync("/api/auth/my-pin", new PinRequest("9042"), Token));
        Assert.True((await store.Counter.PingAsync()).Revision > revision);

        async Task<string> StampAsync() => (await store.Counter.StateAsync())["people"]!.AsArray()
            .Single(person => person!["id"]!.GetValue<Guid>() == store.CashierId)!["accessStamp"]!.GetValue<string>();
    }

    [Fact]
    public void Lo_que_se_puede_sin_internet_es_lo_mismo_en_la_tableta()
    {
        var file = RuleFiles.Read("offline.json").AsObject();
        Assert.Equal(Enum.GetValues<DeviceRole>().Length, file.Count);
        foreach (var role in Enum.GetValues<DeviceRole>())
        {
            var expected = file[role.ToString().ToLowerInvariant()]!.AsArray().Select(name => name.Deserialize<Permission>(ApiHost.Json));
            Assert.Equal(expected.Order(), Enum.GetValues<Permission>().Where(permission => DevicePermissions.Allows(role, permission)).Order());
        }
    }

    private static async Task<string?> LetterAsync(TestTablet tablet) => (await ApiHost.MeAsync(tablet.Http)).Device!.Letter;

    private static object NewOrder(TestStore store, Guid orderId, Guid dayId, int folio, string letter, decimal? paid = null) => new
    {
        orderId,
        salesDayId = dayId,
        folio,
        folioLetter = letter,
        publicToken = ScenarioShop.NewPublicToken(),
        items = new[] { new { itemId = Guid.CreateVersion7(), productId = store.ProductId, optionIds = Array.Empty<Guid>(), unitPrice = 50 } },
        payments = paid is { } amount ? new[] { new { paymentId = Guid.CreateVersion7(), method = "cash", amount } } : [],
    };
}
