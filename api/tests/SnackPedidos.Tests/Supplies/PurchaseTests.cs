using System.Net;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Supplies;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Supplies;

public sealed class PurchaseTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Una_compra_pagada_de_la_caja_cuadra_en_el_corte()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 3, 10, pack: "caja", packQuantity: 50);
        var corn = await pantry.AddAsync("Elote", 1_000, 500, SupplyUnit.Gram);
        var supplier = await AddSupplierAsync(pantry, "Don Beto", cups, corn);
        await pantry.AnswerAsync((await pantry.AlertOfAsync(cups))!.Id, StockAnswer.Buy);
        await store.SellAsync(paid: 50);

        var purchase = new
        {
            purchaseId = Guid.CreateVersion7(),
            supplierId = supplier,
            lines = new[] { new { supplyId = cups, quantity = 100, price = 90.5m }, new { supplyId = corn, quantity = 2_500, price = 75m } },
        };
        var payload = new { movementId = Guid.CreateVersion7(), kind = "out", reason = "Compra a Don Beto", amount = 165.5, purchase };
        var command = TestTablet.Command(store.CashierId, "cash.move", payload, api.Clock.GetUtcNow());
        Assert.Equal(CommandStatus.Applied, Assert.Single((await store.Counter.SendAsync(command)).Results).Status);
        Assert.Equal(CommandStatus.Duplicate, Assert.Single((await store.Counter.SendAsync(command)).Results).Status);

        var state = await pantry.ReadAsync();
        Assert.Equal([103m, 3_500m], new[] { cups, corn }.Select(id => state.Supplies.Single(supply => supply.Id == id).Estimated));
        Assert.Equal((0, 0), (state.Alerts.Count, state.ShoppingList.Count));

        // Una caja de 50 y un kilo: como se compra.
        Assert.Equal([45.25m, 30m], new[] { cups, corn }.Select(id => state.Suppliers.Single().Supplies.Single(item => item.SupplyId == id).LastPrice));
        var saved = Assert.Single((await ReadPurchasesAsync(store)).Purchases);
        Assert.Equal(("Don Beto", "Caro", 165.5m, true, 2), (saved.Supplier, saved.Person, saved.Total, saved.PaidFromDrawer, saved.Lines.Count));

        // 500 de caja chica + 50 de la venta − 165.50 de la compra = 384.50.
        await DeliverAsync(store);
        await store.Counter.ApplyAsync(store.CashierId, "day.close", new
        {
            salesDayId = store.DayId,
            countedCash = 384.5,
            countedCard = 0,
            countedTransfer = 0,
            leftForNext = 0,
        });
        var closing = await ApiHost.ReadAsync<ClosingDetail>(store.Owner.GetAsync($"/api/admin/closings/{store.DayId}", Token));
        Assert.Equal((384.5m, 384.5m), closing.Result!.Methods.Where(line => line.Method == PaymentMethod.Cash).Select(line => (line.Expected, line.Counted)).Single());
        Assert.Equal(("Compra a Don Beto", 165.5m), closing.Movements.Select(line => (line.Reason, line.Amount)).Single());
    }

    [Fact]
    public async Task Si_la_compra_no_se_puede_guardar_tampoco_sale_el_dinero()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 3);

        Assert.Equal("amount_invalid", await TryAsync(80, new { supplyId = cups, quantity = 50, price = 90 }));
        Assert.Equal("amount_invalid", await TryAsync(90, new { supplyId = cups, quantity = 0, price = 90 }));
        Assert.Equal("supply_not_found", await TryAsync(90, new { supplyId = Guid.CreateVersion7(), quantity = 50, price = 90 }));
        Assert.Equal("supplier_not_found", await TryAsync(90, new { supplyId = cups, quantity = 50, price = 90 }, supplier: Guid.CreateVersion7()));
        Assert.Equal("invalid_payload", await TryAsync(90, new { supplyId = cups, quantity = 50, price = 90 }, kind: "in"));

        Assert.Empty((await store.Counter.StateAsync())["day"]!["movements"]!.AsArray());
        Assert.Equal(3, await pantry.StockOfAsync(cups));
        Assert.Empty((await ReadPurchasesAsync(store)).Purchases);

        Task<string?> TryAsync(decimal amount, object line, string kind = "out", Guid? supplier = null) => store.Counter.TryAsync(
            store.CashierId,
            "cash.move",
            new
            {
                movementId = Guid.CreateVersion7(),
                kind,
                reason = "Compra",
                amount,
                purchase = new { purchaseId = Guid.CreateVersion7(), supplierId = supplier, lines = new[] { line } },
            });
    }

    [Fact]
    public async Task Una_compra_pagada_con_otro_dinero_no_toca_la_caja_y_no_se_registra_dos_veces()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 3, 10);
        var request = new PurchaseRequest(Guid.CreateVersion7(), [new PurchaseLineRequest(cups, 50, 45)]);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, pantry.PostAsync("purchases", request));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, pantry.PostAsync("purchases", request));
        await ApiHost.ExpectAsync(
            HttpStatusCode.BadRequest,
            pantry.PostAsync("purchases", new PurchaseRequest(Guid.CreateVersion7(), [new(cups, 1, 1), new(cups, 2, 2)])));

        Assert.Equal((53m, null), (await pantry.StockOfAsync(cups), await pantry.AlertOfAsync(cups)));
        Assert.Empty((await store.Counter.StateAsync())["day"]!["movements"]!.AsArray());
        var saved = Assert.Single((await ReadPurchasesAsync(store)).Purchases);
        Assert.Equal((null, "Ana", 45m, false), (saved.Supplier, saved.Person, saved.Total, saved.PaidFromDrawer));
    }

    [Fact]
    public async Task Las_compras_se_ven_por_partes()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var ice = await pantry.AddAsync("Hielo", 0);
        for (var number = 1; number <= 32; number++)
        {
            await ApiHost.ExpectAsync(
                HttpStatusCode.NoContent, pantry.PostAsync("purchases", new PurchaseRequest(Guid.CreateVersion7(), [new(ice, 1, number)])));
        }

        var first = await ReadPurchasesAsync(store);
        Assert.Equal((30, true, 32m), (first.Purchases.Count, first.HasMore, first.Purchases[0].Total));
        var rest = await ReadPurchasesAsync(store, first.Purchases[^1].At);
        Assert.Equal((2, false, 1m), (rest.Purchases.Count, rest.HasMore, rest.Purchases[^1].Total));
    }

    [Fact]
    public async Task El_proveedor_guarda_sus_dias_lo_que_vende_y_su_ultimo_precio()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var corn = await pantry.AddAsync("Elote", 0, 0, SupplyUnit.Gram, "bolsa", 5_000);
        var cups = await pantry.AddAsync("Vasos", 0);
        var beto = await AddSupplierAsync(pantry, "Don Beto", corn);
        var lupita = await AddSupplierAsync(pantry, "Abarrotes Lupita", corn, cups);
        await BuyAsync(beto, 5_000, 200);
        await BuyAsync(lupita, 10_000, 380);
        await BuyAsync(beto, 5_000, 210);

        // Se le compra a quien se le compró la última vez.
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, pantry.PutAsync($"shopping-list/{corn}", new ShoppingRequest()));
        Assert.Equal(new ShoppingItemView(corn, beto, null), Assert.Single((await pantry.ReadAsync()).ShoppingList));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, pantry.PutAsync($"shopping-list/{corn}", new ShoppingRequest(15_000, lupita)));
        Assert.Equal(new ShoppingItemView(corn, lupita, 15_000), Assert.Single((await pantry.ReadAsync()).ShoppingList));

        // La bolsa ahora trae 2.5 kg: el precio de la bolsa se ajusta.
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, pantry.PutAsync($"supplies/{corn}", new SaveSupplyRequest("Elote", SupplyUnit.Gram, 0, "bolsa", 2_500)));
        Assert.Equal((105m, 95m), (await PriceAsync(beto), await PriceAsync(lupita)));

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, pantry.PutAsync(
            $"suppliers/{beto}", new SaveSupplierRequest("Beto Elotes", [4, 1, 1], [corn], "Beto", "899 123 4567")));
        var saved = (await pantry.ReadAsync()).Suppliers.Single(supplier => supplier.Id == beto);
        Assert.Equal(("Beto Elotes", "Beto", "899 123 4567", 105m), (saved.Name, saved.ContactName, saved.Phone, saved.Supplies.Single().LastPrice));
        Assert.Equal([1, 4], saved.VisitDays);
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, pantry.PutAsync($"suppliers/{beto}", new SaveSupplierRequest("Beto", [7], [])));

        Task BuyAsync(Guid supplier, decimal quantity, decimal price) => ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, pantry.PostAsync("purchases", new PurchaseRequest(Guid.CreateVersion7(), [new(corn, quantity, price)], supplier)));

        async Task<decimal?> PriceAsync(Guid supplier) =>
            (await pantry.ReadAsync()).Suppliers.Single(entry => entry.Id == supplier).Supplies.Single(item => item.SupplyId == corn).LastPrice;
    }

    [Fact]
    public async Task Tambien_se_guardan_las_tiendas_a_donde_hay_que_ir()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cheese = await pantry.AddAsync("Queso", 1_000, 500, SupplyUnit.Gram);
        var visitor = await AddSupplierAsync(pantry, "Don Beto", cheese);
        var club = (await ApiHost.ReadAsync<CreatedResponse>(pantry.PostAsync("suppliers", new SaveSupplierRequest(
            "City Club", [6], [cheese], Kind: SupplierKind.Store, Address: " Blvd. Hidalgo 100 ", Note: "Socio 123\nCierra a las 9",
            Latitude: 26.0501234m, Longitude: -98.3002m)))).Id;

        var saved = (await pantry.ReadAsync()).Suppliers;
        Assert.Equal((SupplierKind.Visits, null, null), Place(visitor));
        Assert.Equal((SupplierKind.Store, "Blvd. Hidalgo 100", "Socio 123\nCierra a las 9"), Place(club));
        var pinned = saved.Single(entry => entry.Id == club);
        Assert.Equal((26.050123m, -98.3002m), (pinned.Latitude, pinned.Longitude));
        foreach (var (latitude, longitude) in new (decimal?, decimal?)[] { (26.05m, null), (null, -98.3m), (40.4m, -3.7m) })
        {
            await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, pantry.PutAsync(
                $"suppliers/{club}", new SaveSupplierRequest("City Club", [], [], Kind: SupplierKind.Store, Latitude: latitude, Longitude: longitude)));
        }

        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, pantry.PutAsync(
            $"suppliers/{club}", new SaveSupplierRequest("City Club", [], [], Kind: SupplierKind.Store, Address: new string('a', 161))));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, pantry.PutAsync(
            $"suppliers/{club}", new SaveSupplierRequest("City Club", [], [], Kind: SupplierKind.Store, Note: new string('a', 201))));

        (SupplierKind, string?, string?) Place(Guid id)
        {
            var supplier = saved.Single(entry => entry.Id == id);
            return (supplier.Kind, supplier.Address, supplier.Note);
        }
    }

    private static async Task<Guid> AddSupplierAsync(TestPantry pantry, string name, params Guid[] supplies) =>
        (await ApiHost.ReadAsync<CreatedResponse>(pantry.PostAsync("suppliers", new SaveSupplierRequest(name, [1], supplies)))).Id;

    private static Task<PurchasePage> ReadPurchasesAsync(TestStore store, DateTimeOffset? before = null) => ApiHost.ReadAsync<PurchasePage>(
        store.Owner.GetAsync("/api/admin/purchases" + (before is { } limit ? $"?before={Uri.EscapeDataString(limit.ToString("O"))}" : string.Empty), Token));

    private static async Task DeliverAsync(TestStore store)
    {
        foreach (var order in (await store.Counter.StateAsync())["orders"]!.AsArray())
        {
            var orderId = order!["id"]!.GetValue<Guid>();
            await store.FinishAsync(orderId, order["items"]![0]!["id"]!.GetValue<Guid>());
            await store.Counter.ApplyAsync(store.CashierId, "order.deliver", new { orderId });
        }
    }
}
