using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Commands;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Commands;

/// <summary>Varias peticiones a la vez contra el mismo negocio: nada se duplica ni se calcula sobre datos viejos.</summary>
public sealed class SimultaneousCommandTests(ApiHost api) : IClassFixture<ApiHost>
{
    [Fact]
    public async Task Veinte_pedidos_a_la_vez_nunca_repiten_numero()
    {
        using var store = await TestStore.CreateAsync(api);
        var before = (await store.Counter.PingAsync()).Revision;
        var results = await AtOnceAsync(20, _ =>
            store.Counter.SendAsync(TestTablet.Command(store.CashierId, "order.create", store.NewOrder(Guid.CreateVersion7()))));

        Assert.Equal(Enumerable.Range(1, 20), results.Select(result => result.Results[0].Folio!.Value).Order());
        Assert.Equal(Enumerable.Range(1, 20).Select(step => before + step), results.Select(result => result.Revision).Order());
        Assert.Equal(20, (await store.Counter.StateAsync())["orders"]!.AsArray().Count);
    }

    [Fact]
    public async Task El_mismo_cambio_mandado_diez_veces_a_la_vez_se_aplica_una()
    {
        using var store = await TestStore.CreateAsync(api);
        var before = (await store.Counter.PingAsync()).Revision;
        var command = TestTablet.Command(store.CashierId, "order.create", store.NewOrder(Guid.CreateVersion7(), paid: 50));
        var results = (await AtOnceAsync(10, _ => store.Counter.SendAsync(command))).Select(result => result.Results[0]).ToList();

        Assert.Single(results, result => result.Status == CommandStatus.Applied);
        Assert.Equal(9, results.Count(result => result is { Status: CommandStatus.Duplicate, OriginalStatus: CommandStatus.Applied }));
        Assert.Single(results.Select(result => (result.Revision, result.Folio)).Distinct());

        var state = await store.Counter.StateAsync();
        Assert.Single(Assert.Single(state["orders"]!.AsArray())!["payments"]!.AsArray());
        Assert.Equal(before + 1, state["revision"]!.GetValue<long>());
    }

    [Fact]
    public async Task Dos_cobros_a_la_vez_no_cobran_de_mas()
    {
        using var store = await TestStore.CreateAsync(api);
        var (orderId, _) = await store.SellAsync();
        var codes = await AtOnceAsync(8, _ => store.Counter.TryAsync(
            store.CashierId, "payment.add", new { orderId, paymentId = Guid.CreateVersion7(), kind = "payment", method = "card", amount = 50 }));

        Assert.Single(codes, code => code is null);
        Assert.Equal(7, codes.Count(code => code == "payment_exceeds_balance"));
    }

    [Fact]
    public async Task Dos_aperturas_a_la_vez_dejan_un_solo_dia()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var codes = await AtOnceAsync(6, _ => store.Counter.TryAsync(
            store.CashierId, "day.open", new { salesDayId = Guid.CreateVersion7(), openingCash = 100 }));

        Assert.Single(codes, code => code is null);
        Assert.Equal(5, codes.Count(code => code == "day_already_open"));
    }

    /// <summary>La tableta que regresa de estar sin internet manda todo junto, y mientras tanto la otra caja sigue cobrando.</summary>
    [Fact]
    public async Task Un_lote_de_cien_ventas_deja_pasar_a_la_otra_caja()
    {
        using var store = await TestStore.CreateAsync(api);
        var batch = Enumerable.Range(0, CommandProcessor.MaxCommands)
            .Select(_ => TestTablet.Command(store.CashierId, "order.create", store.NewOrder(Guid.CreateVersion7())))
            .ToArray();
        var sending = store.Counter.SendAsync(batch);
        var others = new List<long>();
        while (!sending.IsCompleted)
        {
            var other = await store.Counter.SendAsync(TestTablet.Command(store.CashierId, "order.create", store.NewOrder(Guid.CreateVersion7())));
            others.Add(other.Results[0].Revision!.Value);
        }

        var sent = await sending;
        Assert.Equal(batch.Select(command => command.CommandId), sent.Results.Select(result => result.CommandId));
        Assert.All(sent.Results, result => Assert.Equal(CommandStatus.Applied, result.Status));
        Assert.Contains(others, revision => revision > sent.Results[0].Revision && revision < sent.Results[^1].Revision);

        var repeated = await store.Counter.SendAsync(batch);
        Assert.All(repeated.Results, result => Assert.Equal(CommandStatus.Duplicate, result.Status));
        Assert.Equal(sent.Results.Select(result => result.Folio), repeated.Results.Select(result => result.Folio));
    }

    /// <summary>Anotar que la tableta sigue viva nunca detiene lo que está pidiendo.</summary>
    [Fact]
    public async Task Las_peticiones_de_una_tableta_no_se_esperan_entre_si()
    {
        using var store = await TestStore.CreateAsync(api);
        await store.EditAsync(async db =>
        {
            var longAgo = DateTimeOffset.UtcNow.AddHours(-1);
            await db.Set<Device>().ExecuteUpdateAsync(set => set.SetProperty(device => device.LastSeenAt, longAgo));
            await db.Set<UserSession>().ExecuteUpdateAsync(set => set.SetProperty(session => session.ExpiresAt, DateTimeOffset.UtcNow.AddHours(1)));
        });

        // Otra petición se quedó a medias con las dos filas apartadas.
        var answered = false;
        await store.EditAsync(async db =>
        {
            await db.Set<Device>().ExecuteUpdateAsync(set => set.SetProperty(device => device.Name, device => device.Name));
            await db.Set<UserSession>().ExecuteUpdateAsync(set => set.SetProperty(session => session.Method, session => session.Method));
            var asking = store.Counter.StateAsync();
            answered = await Task.WhenAny(asking, Task.Delay(TimeSpan.FromSeconds(8), TestContext.Current.CancellationToken)) == asking;
        });
        Assert.True(answered, "La tableta se quedó esperando a que otra petición suya terminara");
    }

    private static Task<T[]> AtOnceAsync<T>(int count, Func<int, Task<T>> run) =>
        Task.WhenAll(Enumerable.Range(0, count).Select(position => Task.Run(() => run(position))));
}
