using System.Net;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Supplies;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Supplies;

/// <summary>El dinero que sale de la caja para un proveedor: a quién fue, qué llegó y qué regresó.</summary>
public sealed class SupplierPaymentTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Lo_que_sobro_de_la_compra_regresa_a_la_caja_y_los_insumos_suben()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 3, 10, pack: "caja", packQuantity: 50);
        var club = await AddSupplierAsync(pantry, "City Club", SupplierKind.Store);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, pantry.PutAsync($"shopping-list/{cups}", new ShoppingRequest(100, club)));

        var movementId = await TakeAsync(store, 200, "Compra en City Club", club);
        var pending = Assert.Single((await store.Counter.StateAsync())["pendingPurchases"]!.AsArray())!;
        Assert.Equal((movementId, club, 200m), (pending["movementId"]!.GetValue<Guid>(), pending["supplierId"]!.GetValue<Guid>(), pending["left"]!.GetValue<decimal>()));
        Assert.Equal("City Club", Assert.Single((await store.Counter.StateAsync())["suppliers"]!.AsArray())!["name"]!.GetValue<string>());
        var waiting = Assert.Single((await pantry.ReadAsync()).PendingPurchases);
        Assert.Equal((movementId, club, "Caro", 200m), (waiting.MovementId, waiting.SupplierId, waiting.Person, waiting.Left));

        // Antes de anotarlo cuenta como pagado, aunque no se sepa qué llegó.
        var before = await PaymentsAsync(store, club);
        Assert.Equal((200m, SupplierPaymentKind.Pending), (before.LastMonth, Assert.Single(before.Payments).Kind));

        var settle = TestTablet.Command(store.CashierId, "cash.settle", new
        {
            movementId,
            purchase = Purchase(club, (cups, 100, 150.5m)),
            adjustment = new { movementId = Guid.CreateVersion7(), reason = "Sobrante de City Club", amount = 49.5 },
        }, api.Clock.GetUtcNow());
        Assert.Equal(CommandStatus.Applied, Assert.Single((await store.Counter.SendAsync(settle)).Results).Status);
        Assert.Equal(CommandStatus.Duplicate, Assert.Single((await store.Counter.SendAsync(settle)).Results).Status);
        Assert.Equal("purchase_not_pending", await store.Counter.TryAsync(store.CashierId, "cash.settle", new { movementId }));

        var state = await store.Counter.StateAsync();
        Assert.Empty(state["pendingPurchases"]!.AsArray());
        Assert.Equal(
            [("Compra en City Club", "out", 200m), ("Sobrante de City Club", "in", 49.5m)],
            state["day"]!["movements"]!.AsArray().Select(Movement));
        var supplies = await pantry.ReadAsync();
        Assert.Equal((103m, 0, 0), (supplies.Supplies.Single().Estimated, supplies.ShoppingList.Count, supplies.PendingPurchases.Count));
        Assert.Equal(75.25m, supplies.Suppliers.Single().Supplies.Single().LastPrice);
        var purchase = Assert.Single((await PurchasesAsync(store)).Purchases);
        Assert.Equal(("City Club", 150.5m, true, 0m), (purchase.Supplier, purchase.Total, purchase.PaidFromDrawer, purchase.Difference));

        var after = await PaymentsAsync(store, club);
        var payment = Assert.Single(after.Payments);
        Assert.Equal((150.5m, 150.5m, "Caro", SupplierPaymentKind.Purchase), (after.LastMonth, payment.Amount, payment.Person, payment.Kind));

        // 500 de caja chica − 200 que salieron + 49.50 que regresaron.
        await store.Counter.ApplyAsync(store.CashierId, "day.close", new
        {
            salesDayId = store.DayId,
            countedCash = 349.5,
            countedCard = 0,
            countedTransfer = 0,
            leftForNext = 0,
        });
        var closing = await ApiHost.ReadAsync<ClosingDetail>(store.Owner.GetAsync($"/api/admin/closings/{store.DayId}", Token));
        Assert.Equal((349.5m, 349.5m), closing.Result!.Methods.Where(line => line.Method == PaymentMethod.Cash).Select(line => (line.Expected, line.Counted)).Single());
    }

    [Fact]
    public async Task Si_costo_mas_lo_que_falto_sale_de_la_caja_o_queda_como_pagado_aparte()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 0);
        var beto = await AddSupplierAsync(pantry, "Don Beto");

        var first = await TakeAsync(store, 100, "Pago a Don Beto", beto);
        Assert.Equal("not_enough_cash", await SettleAsync(first, 1_000, 900));
        Assert.Equal("amount_invalid", await SettleAsync(first, 130, 20));
        Assert.Equal("supply_not_found", await store.Counter.TryAsync(
            store.CashierId, "cash.settle", new { movementId = first, purchase = Purchase(beto, (Guid.CreateVersion7(), 1, 130)) }));
        Assert.Null(await SettleAsync(first, 130, 30));

        var second = await TakeAsync(store, 100, "Pago a Don Beto", beto);
        Assert.Null(await SettleAsync(second, 120, null));
        var third = await TakeAsync(store, 100, "Pago a Don Beto", beto);
        Assert.Null(await SettleAsync(third, 70, null));

        var movements = (await store.Counter.StateAsync())["day"]!["movements"]!.AsArray().Select(Movement);
        Assert.Equal([100m, 30m, 100m, 100m], movements.Select(movement => movement.Amount));
        Assert.All(movements, movement => Assert.Equal("out", movement.Kind));

        // La última: se sacaron 100, costó 70 y nadie regresó los otros 30.
        Assert.Equal([30m, -20m, 0m], (await PurchasesAsync(store)).Purchases.Select(purchase => purchase.Difference));

        Task<string?> SettleAsync(Guid movementId, decimal price, decimal? adjustment) => store.Counter.TryAsync(store.CashierId, "cash.settle", new
        {
            movementId,
            purchase = Purchase(beto, (cups, 10, price)),
            adjustment = adjustment is { } amount ? new { movementId = Guid.CreateVersion7(), reason = "Faltó para Don Beto", amount } : null,
        });
    }

    [Fact]
    public async Task Cada_proveedor_ensena_sus_pagos_y_lo_que_regreso_no_cuenta()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 0);
        var beto = await AddSupplierAsync(pantry, "Don Beto");
        var other = await AddSupplierAsync(pantry, "Abarrotes Lupita");

        await TakeAsync(store, 40, "Pago a Don Beto", beto, needsPurchase: false);
        var returned = await TakeAsync(store, 60, "Pago a Don Beto", beto);
        await store.Counter.ApplyAsync(store.CashierId, "cash.settle", new
        {
            movementId = returned,
            adjustment = new { movementId = Guid.CreateVersion7(), reason = "Sobrante de Don Beto", amount = 60 },
        });
        await store.Counter.ApplyAsync(store.CashierId, "cash.settle", new { movementId = await TakeAsync(store, 25, "Pago a Don Beto", beto) });
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, pantry.PostAsync(
            "purchases", new PurchaseRequest(Guid.CreateVersion7(), [new PurchaseLineRequest(cups, 5, 15)], beto)));

        // Al final se compró en otro lado: el pago es de quien vendió.
        await store.Counter.ApplyAsync(store.CashierId, "cash.settle", new
        {
            movementId = await TakeAsync(store, 80, "Pago a Don Beto", beto),
            purchase = Purchase(other, (cups, 5, 80)),
        });

        var payments = await PaymentsAsync(store, beto);
        Assert.Equal((80m, false), (payments.LastMonth, payments.HasMore));
        Assert.Equal(
            [(15m, SupplierPaymentKind.PurchaseAside), (25m, SupplierPaymentKind.Payment), (40m, SupplierPaymentKind.Payment)],
            payments.Payments.Select(payment => (payment.Amount, payment.Kind)));
        var elsewhere = Assert.Single((await PaymentsAsync(store, other)).Payments);
        Assert.Equal((80m, "Caro"), (elsewhere.Amount, elsewhere.Person));

        var older = await PaymentsAsync(store, beto, payments.Payments[0].At);
        Assert.Equal([25m, 40m], older.Payments.Select(payment => payment.Amount));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, store.Owner.GetAsync($"/api/admin/suppliers/{Guid.CreateVersion7()}/payments", Token));
    }

    [Fact]
    public async Task Desde_su_celular_la_duena_anota_la_compra_y_el_sobrante_se_recibe_en_la_caja()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 0);
        var movementId = await TakeAsync(store, 100, "Compra en City Club", null);
        var request = new SettlePurchaseRequest(new PurchaseRequest(Guid.CreateVersion7(), [new PurchaseLineRequest(cups, 5, 87)]));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, SettleAsync(movementId, request));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, SettleAsync(movementId, request));
        await ApiHost.ExpectAsync(HttpStatusCode.Conflict, SettleAsync(movementId, new SettlePurchaseRequest()));
        Assert.Equal(5, await pantry.StockOfAsync(cups));

        // La caja no se tocó: el mostrador ve que faltan 13 por regresar.
        var state = await store.Counter.StateAsync();
        Assert.Single(state["day"]!["movements"]!.AsArray());
        var pending = Assert.Single(state["pendingPurchases"]!.AsArray())!;
        Assert.Equal((13m, true), (pending["left"]!.GetValue<decimal>(), pending["isBought"]!.GetValue<bool>()));
        Assert.Equal((13m, true), await DifferenceAsync());

        Assert.Equal("purchase_not_pending", await store.Counter.TryAsync(
            store.CashierId, "cash.settle", new { movementId, purchase = Purchase(null, (cups, 5, 13)) }));
        Assert.Equal("amount_invalid", await ReturnAsync(100));
        Assert.Null(await ReturnAsync(13));
        Assert.Equal("purchase_not_pending", await ReturnAsync(13));
        Assert.Equal((0m, false), await DifferenceAsync());
        Assert.Equal(("Sobrante", "in", 13m), Movement((await store.Counter.StateAsync())["day"]!["movements"]!.AsArray()[^1]));

        // El que se queda con el sobrante también queda escrito.
        var kept = await TakeAsync(store, 50, "Hielo o insumos", null);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, SettleAsync(kept, new(new(Guid.CreateVersion7(), [new(cups, 1, 40)]))));
        await store.Counter.ApplyAsync(store.CashierId, "cash.settle", new { movementId = kept });
        Assert.Equal((10m, false), await DifferenceAsync());

        // Y si solo fue un pago, no hay nada más que esperar.
        var paid = await TakeAsync(store, 20, "Pago a proveedor", null);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, SettleAsync(paid, new SettlePurchaseRequest()));
        Assert.Empty((await pantry.ReadAsync()).PendingPurchases);
        Assert.Equal((store.OwnerId, null, true), await store.QueryAsync(async db =>
        {
            var settlement = await db.Set<CashSettlement>().SingleAsync(entity => entity.CashMovementId == paid, Token);
            return (settlement.StaffMemberId, settlement.DeviceId, settlement.SignedIn);
        }));

        Task<HttpResponseMessage> SettleAsync(Guid id, SettlePurchaseRequest body) => pantry.PostAsync($"pending-purchases/{id}", body);

        Task<string?> ReturnAsync(decimal amount) => store.Counter.TryAsync(store.CashierId, "cash.settle", new
        {
            movementId,
            adjustment = new { movementId = Guid.CreateVersion7(), reason = "Sobrante", amount },
        });

        async Task<(decimal, bool)> DifferenceAsync()
        {
            var last = (await PurchasesAsync(store)).Purchases[0];
            return (last.Difference, last.AwaitsReturn);
        }
    }

    [Fact]
    public async Task Lo_que_se_saco_practicando_ya_no_se_espera_al_empezar_de_verdad()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var beto = await AddSupplierAsync(pantry, "Don Beto", SupplierKind.Visits);
        var movementId = await TakeAsync(store, 100, "Compra a Don Beto", beto);
        Assert.Single((await pantry.ReadAsync()).PendingPurchases);
        Assert.Equal(100m, (await PaymentsAsync(store, beto)).LastMonth);

        await store.Counter.ApplyAsync(
            store.CashierId,
            "day.close",
            new { salesDayId = store.DayId, countedCash = 400, countedCard = 0, countedTransfer = 0, leftForNext = 0 });
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.PostAsync("/api/admin/plan/start", null, Token));

        Assert.Empty((await pantry.ReadAsync()).PendingPurchases);
        Assert.Empty((await store.Counter.StateAsync())["pendingPurchases"]!.AsArray());
        Assert.Equal("purchase_not_pending", await store.Counter.TryAsync(store.CashierId, "cash.settle", new { movementId }));
        var payments = await PaymentsAsync(store, beto);
        Assert.Equal((0m, 0), (payments.LastMonth, payments.Payments.Count));
    }

    [Fact]
    public async Task Las_cuentas_de_una_salida_no_se_pueden_cambiar_ni_borrar()
    {
        using var store = await TestStore.CreateAsync(api);
        var movementId = await TakeAsync(store, 20, "Pago a proveedor", null);
        await store.Counter.ApplyAsync(store.CashierId, "cash.settle", new { movementId });
        await Assert.ThrowsAnyAsync<Exception>(() => store.EditAsync(db =>
            db.Set<CashSettlement>().ExecuteUpdateAsync(set => set.SetProperty(entity => entity.SignedIn, false), Token)));
        await Assert.ThrowsAnyAsync<Exception>(() => store.EditAsync(db => db.Set<CashSettlement>().ExecuteDeleteAsync(Token)));
    }

    [Fact]
    public async Task Solo_una_salida_lleva_proveedor_o_compra_pendiente()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var beto = await AddSupplierAsync(pantry, "Don Beto");
        Assert.Equal("invalid_payload", await MoveAsync(new { movementId = Guid.CreateVersion7(), kind = "in", reason = "Cambio", amount = 5, supplierId = beto }));
        Assert.Equal("invalid_payload", await MoveAsync(new { movementId = Guid.CreateVersion7(), kind = "in", reason = "Cambio", amount = 5, needsPurchase = true }));
        Assert.Equal("supplier_not_found", await MoveAsync(new { movementId = Guid.CreateVersion7(), kind = "out", reason = "Pago", amount = 5, supplierId = Guid.CreateVersion7() }));

        // Sin internet se le pagó a alguien que mientras tanto quitaron: el dinero ya salió y así debe quedar.
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, pantry.PutAsync($"suppliers/{beto}", new SaveSupplierRequest("Don Beto", [], [], Active: false)));
        Assert.Empty((await store.Counter.StateAsync())["suppliers"]!.AsArray());
        Assert.Null(await MoveAsync(new { movementId = Guid.CreateVersion7(), kind = "out", reason = "Pago a Don Beto", amount = 5, supplierId = beto, offline = true }));
        Assert.Equal(5m, (await PaymentsAsync(store, beto)).LastMonth);

        Task<string?> MoveAsync(object payload) => store.Counter.TryAsync(store.CashierId, "cash.move", payload);
    }

    private static async Task<Guid> TakeAsync(TestStore store, decimal amount, string reason, Guid? supplierId, bool needsPurchase = true)
    {
        var movementId = Guid.CreateVersion7();
        await store.Counter.ApplyAsync(store.CashierId, "cash.move", new { movementId, kind = "out", reason, amount, supplierId, needsPurchase });
        return movementId;
    }

    private static object Purchase(Guid? supplierId, params (Guid SupplyId, decimal Quantity, decimal Price)[] lines) => new
    {
        purchaseId = Guid.CreateVersion7(),
        supplierId,
        lines = Array.ConvertAll(lines, line => new { supplyId = line.SupplyId, quantity = line.Quantity, price = line.Price }),
    };

    private static (string Reason, string Kind, decimal Amount) Movement(JsonNode? movement) =>
        (movement!["reason"]!.GetValue<string>(), movement["kind"]!.GetValue<string>(), movement["amount"]!.GetValue<decimal>());

    private static async Task<Guid> AddSupplierAsync(TestPantry pantry, string name, SupplierKind kind = SupplierKind.Visits) =>
        (await ApiHost.ReadAsync<CreatedResponse>(pantry.PostAsync("suppliers", new SaveSupplierRequest(name, [1], [], Kind: kind)))).Id;

    private static Task<PurchasePage> PurchasesAsync(TestStore store) =>
        ApiHost.ReadAsync<PurchasePage>(store.Owner.GetAsync("/api/admin/purchases", Token));

    private static Task<SupplierPayments> PaymentsAsync(TestStore store, Guid supplierId, DateTimeOffset? before = null) =>
        ApiHost.ReadAsync<SupplierPayments>(store.Owner.GetAsync(
            $"/api/admin/suppliers/{supplierId}/payments" + (before is { } limit ? $"?before={Uri.EscapeDataString(limit.ToString("O"))}" : string.Empty), Token));
}
