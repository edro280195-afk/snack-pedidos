using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Customers;

/// <summary>"¿Se te antojó algo más?"</summary>
public sealed class AddMoreTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Lo_que_pide_llega_a_cocina_y_se_cobra_solo_si_lo_aceptan()
    {
        using var store = await StoreWithOptionsAsync();
        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen);
        var (orderId, _) = await store.SellAsync(paid: 50);
        var token = await store.TokenOfAsync(orderId);
        using var phone = new TestPhone(api, store.Shop.Slug);

        // Repetir la misma petición, como cuando se corta la señal, no lo pide dos veces.
        var requestId = Guid.CreateVersion7();
        Assert.Null(await phone.AskForMoreAsync(token, store.ProductId, [store.OptionId], requestId));
        Assert.Null(await phone.AskForMoreAsync(token, store.ProductId, [store.OptionId], requestId));

        var waiting = (await phone.OpenAsync(token)).Order;
        Assert.Equal(0, waiting.Balance);
        var asked = Assert.Single(waiting.Items, item => item.RequestState == RequestState.Pending);
        Assert.Equal(60, asked.UnitPrice);

        var order = (await kitchen.StateAsync())["orders"]!.AsArray().Single()!;
        Assert.Contains(order["items"]!.AsArray(), item => item!["requestState"]!.GetValue<string>() == "pending" && item["source"]!.GetValue<string>() == "customer");
        await store.Counter.ApplyAsync(store.CashierId, "request.resolve", new { orderId, itemId = asked.Id, accepted = true });

        var accepted = (await phone.OpenAsync(token)).Order;
        Assert.Equal((110m, 60m), (accepted.Total, accepted.Balance));
        var history = await ApiHost.ReadAsync<JsonArray>(store.Counter.Http.GetAsync($"/api/device/orders/{orderId}/history", Token));
        Assert.Contains(history, entry => entry!["summary"]!.GetValue<string>().StartsWith("El cliente pidió", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Si_no_lo_aceptan_se_le_dice_por_que()
    {
        using var store = await TestStore.CreateAsync(api);
        var (orderId, _) = await store.SellAsync(paid: 50);
        var token = await store.TokenOfAsync(orderId);
        using var phone = new TestPhone(api, store.Shop.Slug);
        await phone.AskForMoreAsync(token, store.ProductId);
        var itemId = (await phone.OpenAsync(token)).Order.Items.Single(item => item.RequestState == RequestState.Pending).Id;
        await store.Counter.ApplyAsync(store.CashierId, "request.resolve", new { orderId, itemId, accepted = false, reason = "Ya no hay" });

        var order = (await phone.OpenAsync(token)).Order;
        Assert.Equal("Ya no hay", order.Items.Single(item => item.Id == itemId).RejectReason);
        Assert.Equal((50m, 0m), (order.Total, order.Balance));
    }

    [Fact]
    public async Task No_se_le_cree_nada_al_celular()
    {
        using var store = await StoreWithOptionsAsync(maxSelect: 1);
        using var other = await TestStore.CreateAsync(api);
        var soldOut = new Product { CategoryId = store.CategoryId, Name = "Agotado", BasePrice = 10, Available = false };
        var removed = new Product { CategoryId = store.CategoryId, Name = "Quitado", BasePrice = 10, Active = false };
        await store.EditAsync(db =>
        {
            db.AddRange(soldOut, removed);
            return Task.CompletedTask;
        });
        var token = await store.TokenOfAsync((await store.SellAsync()).OrderId);
        using var phone = new TestPhone(api, store.Shop.Slug);

        Assert.Equal("product_sold_out", await phone.AskForMoreAsync(token, soldOut.Id));
        Assert.Equal("product_not_found", await phone.AskForMoreAsync(token, removed.Id));
        Assert.Equal("product_not_found", await phone.AskForMoreAsync(token, other.ProductId));
        Assert.Equal("options_invalid", await phone.AskForMoreAsync(token, store.ProductId, [other.OptionId]));
        Assert.Equal("options_invalid", await phone.AskForMoreAsync(token, store.ProductId, [store.OptionId, store.OptionId]));

        // La opción existe, pero ese producto no la ofrece.
        await store.EditAsync(db => db.Set<ProductOptionGroup>().ExecuteDeleteAsync(Token));
        Assert.Equal("options_invalid", await phone.AskForMoreAsync(token, store.ProductId, [store.OptionId]));
        Assert.Single((await phone.OpenAsync(token)).Order.Items);
    }

    [Fact]
    public async Task Hasta_cinco_a_la_vez_y_solo_mientras_se_prepara()
    {
        using var store = await TestStore.CreateAsync(api);
        var (busy, _) = await store.SellAsync(1);
        var (done, item) = await store.SellAsync(2);
        await store.FinishAsync(done, item);
        var (busyToken, doneToken) = (await store.TokenOfAsync(busy), await store.TokenOfAsync(done));
        using var phone = new TestPhone(api, store.Shop.Slug);

        for (var count = 0; count < 5; count++)
        {
            Assert.Null(await phone.AskForMoreAsync(busyToken, store.ProductId));
        }

        Assert.Equal("too_many_requests", await phone.AskForMoreAsync(busyToken, store.ProductId));
        Assert.Equal("request_too_late", await phone.AskForMoreAsync(doneToken, store.ProductId));
    }

    [Fact]
    public async Task Sin_un_mostrador_conectado_lo_manda_a_pedirlo_ahi()
    {
        using var store = await TestStore.CreateAsync(api);
        using var second = await store.LinkAsync(DeviceRole.Counter);
        var token = await store.TokenOfAsync((await store.SellAsync()).OrderId);
        using var phone = new TestPhone(api, store.Shop.Slug);
        api.Clock.Advance(TimeSpan.FromSeconds(61));
        Assert.Equal("counter_away", await phone.AskForMoreAsync(token, store.ProductId));

        // Con que uno de los mostradores dé señal es suficiente.
        await second.PingAsync();
        Assert.Null(await phone.AskForMoreAsync(token, store.ProductId));
    }

    private async Task<TestStore> StoreWithOptionsAsync(int maxSelect = 3)
    {
        var store = await TestStore.CreateAsync(api);
        await store.EditAsync(async db =>
        {
            db.Add(new ProductOptionGroup { ProductId = store.ProductId, OptionGroupId = store.OptionGroupId });
            await db.Set<OptionGroup>().ExecuteUpdateAsync(set => set.SetProperty(group => group.MaxSelect, maxSelect), Token);
        });
        return store;
    }
}
