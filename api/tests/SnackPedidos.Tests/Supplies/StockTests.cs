using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Supplies;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Supplies;

public sealed class StockTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Una_copia_de_las_opciones_gasta_los_mismos_insumos()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        await pantry.AddMenuAsync();
        var corn = await pantry.AddAsync("Elote", 1_000, unit: SupplyUnit.Gram);
        await pantry.OptionUsesAsync(pantry.LargeId, (corn, 80));

        var copy = (await ApiHost.ReadAsync<CreatedResponse>(pantry.PostAsync("catalog/option-groups", new SaveOptionGroupRequest(
            "Tamaño", OptionGroupKind.Choice, [new(null, "Chico", 0, true), new(null, "Grande", 25, CopyOf: pantry.LargeId)])))).Id;

        var menu = await ApiHost.ReadAsync<AdminCatalog>(store.Owner.GetAsync("/api/admin/catalog", Token));
        var large = menu.OptionGroups.Single(group => group.Id == copy).Options.Single(option => option.Name == "Grande");
        var recipes = (await pantry.ReadAsync()).OptionRecipes;
        Assert.Equal(new RecipeAmount(corn, 80), Assert.Single(recipes.Single(recipe => recipe.OwnerId == large.Id).Lines));
        Assert.Equal(2, recipes.Count);

        // Decir que se copió de la opción de otro negocio no trae sus insumos.
        using var other = await TestStore.CreateAsync(api);
        var otherPantry = new TestPantry(api, other);
        await ApiHost.ReadAsync<CreatedResponse>(otherPantry.PostAsync("catalog/option-groups", new SaveOptionGroupRequest(
            "Tamaño", OptionGroupKind.Choice, [new(null, "Chico", 0, true), new(null, "Grande", 25, CopyOf: pantry.LargeId)])));
        Assert.Empty((await otherPantry.ReadAsync()).OptionRecipes);
    }

    /// <summary>
    /// La cuenta a mano. 10 chicos, 8 grandes, 5 grandes sin crema, 4 chicos sin crema y 3 papas, de las que nadie ha dicho
    /// cuánto llevan. Vasos: 10 + 8 + 5 + 4 = 27. Elote: 14 × 150 + 13 × 230 = 5,090 g. Crema: 18 × 30 = 540 g.
    /// </summary>
    [Fact]
    public async Task Vender_30_productos_descuenta_lo_mismo_que_la_cuenta_a_mano()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        await pantry.AddMenuAsync();
        var cups = await pantry.AddAsync("Vasos", 100, 10, pack: "caja", packQuantity: 50);
        var corn = await pantry.AddAsync("Elote desgranado", 12_500, 1_000, SupplyUnit.Gram, "bolsa", 5_000);
        var cream = await pantry.AddAsync("Crema", 2_000, 200, SupplyUnit.Gram);
        await pantry.ProductUsesAsync(store.ProductId, (cups, 1), (corn, 150), (cream, 30));
        await pantry.OptionUsesAsync(pantry.LargeId, (corn, 80));
        await pantry.OptionUsesAsync(pantry.WithoutId, (cream, 30));

        Guid[][] corns =
        [
            .. Enumerable.Repeat(Array.Empty<Guid>(), 10),
            .. Enumerable.Repeat<Guid[]>([pantry.LargeId], 8),
            .. Enumerable.Repeat<Guid[]>([pantry.LargeId, pantry.WithoutId], 5),
            .. Enumerable.Repeat<Guid[]>([pantry.WithoutId], 4),
        ];
        foreach (var chunk in corns.Chunk(9))
        {
            var (orderId, itemIds) = await pantry.OrderAsync(chunk);
            await pantry.FinishAsync(orderId, itemIds);
        }

        var (chipsId, chips) = await pantry.OrderAsync(pantry.ChipsId, [], [], []);
        await pantry.FinishAsync(chipsId, chips);

        var supplies = await pantry.ReadAsync();
        Assert.Equal((73m, 7_410m, 1_460m), (Stock(cups), Stock(corn), Stock(cream)));
        Assert.All(supplies.Supplies, supply => Assert.Equal((0m, null), (supply.Reserved, supply.Level)));
        Assert.Empty(supplies.Alerts);

        // Hay vasos para 73 y elote para 49, pero la crema solo alcanza para 48.
        Assert.Equal([new ProductServings(store.ProductId, 48, cream)], supplies.Servings);

        decimal Stock(Guid id) => supplies.Supplies.Single(supply => supply.Id == id).Estimated;
    }

    [Fact]
    public async Task El_aviso_aparece_al_llegar_al_minimo_y_no_cambia_nada_hasta_que_alguien_responde()
    {
        using var store = await TestStore.CreateAsync(api);
        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 10, 8);
        await pantry.ProductUsesAsync(store.ProductId, (cups, 1));

        // Con el primero quedan 9. El segundo todavía no se prepara, pero ya se necesita: 8 libres, que es el mínimo.
        var (firstId, first) = await pantry.OrderAsync([[]]);
        await pantry.FinishAsync(firstId, first);
        Assert.Null(await pantry.AlertOfAsync(cups));
        var (secondId, second) = await pantry.OrderAsync([[]]);

        var alert = (await pantry.AlertOfAsync(cups))!;
        Assert.Equal((StockAlertLevel.Low, 9m, 1m), (alert.Level, alert.Estimated, alert.Reserved));
        Assert.Equal(alert.Id, Assert.Single(await pantry.AlertsAtAsync(store.Counter))!["id"]!.GetValue<Guid>());
        Assert.Equal("low", Assert.Single(await pantry.AlertsAtAsync(kitchen))!["level"]!.GetValue<string>());

        // Al prepararlo sigue siendo el mismo aviso, con la cuenta al día.
        await pantry.FinishAsync(secondId, second);
        var same = (await pantry.AlertOfAsync(cups))!;
        Assert.Equal((alert.Id, StockAlertLevel.Low, 8m, 0m), (same.Id, same.Level, same.Estimated, same.Reserved));
        await pantry.OrderAsync([[], [], [], [], [], [], [], []]);
        alert = (await pantry.AlertOfAsync(cups))!;
        Assert.Equal((StockAlertLevel.Out, 8m, 8m), (alert.Level, alert.Estimated, alert.Reserved));
        Assert.Equal([store.ProductId], alert.ProductIds);

        var state = await pantry.ReadAsync();
        Assert.Equal((8m, 8m), (state.Supplies.Single().Estimated, state.Supplies.Single().Reserved));
        Assert.Empty(state.ShoppingList);
        Assert.True(await store.QueryAsync(db => db.Set<Product>().AllAsync(product => product.Available, Token)));
    }

    [Fact]
    public async Task Despues_no_molesta_hasta_el_siguiente_dia_salvo_que_se_termine()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 5, 4);
        await pantry.ProductUsesAsync(store.ProductId, (cups, 1));

        await SellAsync(pantry, 1);
        await pantry.AnswerAsync((await pantry.AlertOfAsync(cups))!.Id, StockAnswer.Later);
        await SellAsync(pantry, 1);
        Assert.Null(await pantry.AlertOfAsync(cups));

        await pantry.StartNextDayAsync();
        await SellAsync(pantry, 1);
        var again = (await pantry.AlertOfAsync(cups))!;
        Assert.Equal((StockAlertLevel.Low, 2m), (again.Level, again.Estimated));

        await pantry.AnswerAsync(again.Id, StockAnswer.Later);
        await SellAsync(pantry, 1);
        Assert.Null(await pantry.AlertOfAsync(cups));
        await SellAsync(pantry, 1);
        var finished = (await pantry.AlertOfAsync(cups))!;
        Assert.Equal((StockAlertLevel.Out, 0m), (finished.Level, finished.Estimated));

        // Vender de más tampoco detiene nada: la app avisa, no estorba.
        await SellAsync(pantry, 1);
        Assert.Equal(-1, await pantry.StockOfAsync(cups));
        Assert.Equal(finished.Id, (await pantry.AlertOfAsync(cups))!.Id);

        // Lo contestado no se puede contestar otra vez.
        Assert.Equal("alert_answered", await ApiHost.ExpectAsync(
            HttpStatusCode.Conflict, pantry.PostAsync($"stock-alerts/{again.Id}/resolve", new ResolveAlertRequest(StockAnswer.Buy))));
    }

    [Fact]
    public async Task Comprar_lo_agrega_a_la_lista_y_no_vuelve_a_preguntar_mientras_siga_ahi()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 3, 5);
        await pantry.ProductUsesAsync(store.ProductId, (cups, 1));

        await pantry.AnswerAsync((await pantry.AlertOfAsync(cups))!.Id, StockAnswer.Buy);
        var state = await pantry.ReadAsync();
        Assert.Empty(state.Alerts);
        Assert.Equal(new ShoppingItemView(cups, null, null), Assert.Single(state.ShoppingList));

        await pantry.StartNextDayAsync();
        await SellAsync(pantry, 1);
        Assert.Null(await pantry.AlertOfAsync(cups));

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.DeleteAsync($"/api/admin/shopping-list/{cups}", Token));
        Assert.NotNull(await pantry.AlertOfAsync(cups));
    }

    [Fact]
    public async Task Contar_reemplaza_lo_estimado_y_guarda_la_diferencia()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 10, 8);
        await pantry.ProductUsesAsync(store.ProductId, (cups, 1));
        await SellAsync(pantry, 2);

        // Dice "quedan 8" y en realidad hay 6. Sigue siendo poco, pero ya lo sabe quien contó.
        var alert = (await pantry.AlertOfAsync(cups))!;
        Assert.Equal(new CountResponse(StockAlertLevel.Low, alert.Id, false), await pantry.CountAsync(cups, 6));
        Assert.Equal((6m, null), (await pantry.StockOfAsync(cups), await pantry.AlertOfAsync(cups)));

        // "Agregar a la lista" justo después de contar.
        await pantry.AnswerAsync(alert.Id, StockAnswer.Buy);
        Assert.Single((await pantry.ReadAsync()).ShoppingList);

        // Aparecieron más en la bodega.
        Assert.Equal(new CountResponse(null, null, true), await pantry.CountAsync(cups, 40));
        var history = await ApiHost.ReadAsync<SupplyHistory>(store.Owner.GetAsync($"/api/admin/supplies/{cups}/history", Token));
        Assert.Equal([34m, -2m, 10m], history.Entries.Select(entry => entry.Quantity));
        Assert.Equal([false, false, true], history.Entries.Select(entry => entry.IsFirst));
        Assert.All(history.Entries, entry => Assert.Equal((StockMovementKind.Count, "Ana"), (entry.Kind, entry.Person)));
        Assert.Equal((0m, 0m, 0m), (history.Used, history.Wasted, history.Bought));

        // Y si vuelve a bajar, es un aviso nuevo.
        await SellAsync(pantry, 1);
        Assert.Null(await pantry.AlertOfAsync(cups));
        Assert.Equal(1, (await ApiHost.ReadAsync<SupplyHistory>(store.Owner.GetAsync($"/api/admin/supplies/{cups}/history", Token))).Used);
        await CheckLedgerAsync(store);
    }

    [Fact]
    public async Task Desmarcar_lo_regresa_y_quitar_algo_hecho_cuenta_como_merma()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 10);
        await pantry.ProductUsesAsync(store.ProductId, (cups, 1));
        var (orderId, items) = await pantry.OrderAsync([[], [], []]);
        await pantry.FinishAsync(orderId, items);
        Assert.Equal(7, await pantry.StockOfAsync(cups));

        // Aunque cambien la cantidad, se regresa lo que se había descontado.
        await pantry.ProductUsesAsync(store.ProductId, (cups, 2));
        await pantry.FinishAsync(orderId, [items[0]], done: false);
        Assert.Equal((8m, 2m, 0m), await ReadUseAsync());

        await pantry.DoAsync("item.cancel", new { orderId, itemId = items[1], reason = "Se cayó" });
        Assert.Equal((8m, 1m, 1m), await ReadUseAsync());
        await pantry.DoAsync("item.undoCancel", new { orderId, itemId = items[1] });
        Assert.Equal((8m, 2m, 0m), await ReadUseAsync());

        await pantry.DoAsync("order.cancel", new { orderId, reason = "El cliente se fue" });
        Assert.Equal((8m, 0m, 2m), await ReadUseAsync());
        await pantry.DoAsync("order.undoCancel", new { orderId });
        Assert.Equal((8m, 2m, 0m), await ReadUseAsync());

        await pantry.FinishAsync(orderId, [items[0]]);
        Assert.Equal((6m, 4m, 0m), await ReadUseAsync());
        await CheckLedgerAsync(store);

        async Task<(decimal Stock, decimal Used, decimal Wasted)> ReadUseAsync()
        {
            var history = await ApiHost.ReadAsync<SupplyHistory>(store.Owner.GetAsync($"/api/admin/supplies/{cups}/history", Token));
            return (await pantry.StockOfAsync(cups), history.Used, history.Wasted);
        }
    }

    [Fact]
    public async Task Lo_vendido_sin_internet_antes_del_conteo_no_se_descuenta_dos_veces()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 20, 2);
        await pantry.ProductUsesAsync(store.ProductId, (cups, 1));
        var (orderId, items) = await pantry.OrderAsync([[], [], []]);
        var beforeCount = api.Clock.GetUtcNow();

        // La tableta preparó dos sin internet. Alguien contó 18, porque esos dos ya no estaban, y luego llegó el aviso.
        api.Clock.Advance(TimeSpan.FromMinutes(5));
        await pantry.CountAsync(cups, 18);
        await pantry.DoAsync("item.setDone", new { orderId, itemId = items[0], done = true }, beforeCount);
        await pantry.DoAsync("item.setDone", new { orderId, itemId = items[1], done = true }, beforeCount);
        Assert.Equal(18, await pantry.StockOfAsync(cups));
        await pantry.FinishAsync(orderId, [items[2]]);
        Assert.Equal(17, await pantry.StockOfAsync(cups));

        // La diferencia quedó explicada: no faltaba nada.
        var history = await ApiHost.ReadAsync<SupplyHistory>(store.Owner.GetAsync($"/api/admin/supplies/{cups}/history", Token));
        Assert.Equal([0m, 20m], history.Entries.Select(entry => entry.Quantity));

        // Uno estaba marcado por error desde antes del conteo: el número contado sigue siendo el bueno.
        await pantry.FinishAsync(orderId, [items[0]], done: false);
        Assert.Equal(17, await pantry.StockOfAsync(cups));
        await CheckLedgerAsync(store);
    }

    [Fact]
    public async Task Un_insumo_se_cambia_y_se_quita_sin_perder_su_historia()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 3, 5);
        await pantry.ProductUsesAsync(store.ProductId, (cups, 1));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, pantry.PutAsync($"shopping-list/{cups}", new ShoppingRequest(2)));

        Assert.Equal("name_taken", await ApiHost.ExpectAsync(
            HttpStatusCode.Conflict, pantry.PostAsync("supplies", new SaveSupplyRequest("vasos ", SupplyUnit.Piece, 0, Stock: 1))));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, pantry.PostAsync("supplies", new SaveSupplyRequest("Tapas", SupplyUnit.Piece, 0)));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, pantry.PutAsync($"supplies/{cups}", new SaveSupplyRequest("Vasos", SupplyUnit.Gram, 5)));

        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, pantry.PutAsync($"supplies/{cups}", new SaveSupplyRequest("Vasos chicos", SupplyUnit.Piece, 1, "caja", 50)));
        var saved = (await pantry.ReadAsync()).Supplies.Single();
        Assert.Equal(("Vasos chicos", "caja", 50m, 1m, 3m), (saved.Name, saved.PurchaseUnitName, saved.PurchaseUnitQuantity, saved.MinStock, saved.Estimated));
        Assert.Null(await pantry.AlertOfAsync(cups));

        // Al quitarlo ya no se calcula, no avisa ni queda en la lista; si vuelve, vuelve con sus cantidades.
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, pantry.PutAsync($"supplies/{cups}", new SaveSupplyRequest("Vasos chicos", SupplyUnit.Piece, 9, Active: false)));
        await SellAsync(pantry, 1);
        var without = await pantry.ReadAsync();
        Assert.Equal((0, 0, 0, 0), (without.Alerts.Count, without.ShoppingList.Count, without.ProductRecipes.Count, without.Servings.Count));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, pantry.PostAsync($"supplies/{cups}/count", new CountRequest(4)));

        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, pantry.PutAsync($"supplies/{cups}", new SaveSupplyRequest("Vasos chicos", SupplyUnit.Piece, 1)));
        var back = await pantry.ReadAsync();
        Assert.Equal((3m, 3), (back.Supplies.Single().Estimated, Assert.Single(back.Servings).Count));
    }

    [Fact]
    public async Task Cocina_cuenta_y_contesta_pero_no_administra_ni_ve_precios()
    {
        using var store = await TestStore.CreateAsync(api);
        var pantry = new TestPantry(api, store);
        var cups = await pantry.AddAsync("Vasos", 3, 5);
        await ApiHost.ExpectAsync(HttpStatusCode.OK, pantry.PostAsync("suppliers", new SaveSupplierRequest("Don Beto", [1], [cups])));
        var cook = await ApiHost.HireWithPinAsync(store.Owner, StaffRole.Kitchen, name: "Caro");
        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen, cook);

        var shelf = await ApiHost.ReadAsync<SupplyShelf>(kitchen.Http.GetAsync("/api/admin/supplies/shelf", Token));
        Assert.Equal((1, 0), (shelf.Supplies.Count, shelf.Suppliers.Count));
        Assert.Single((await ApiHost.ReadAsync<SupplyShelf>(store.Counter.Http.GetAsync("/api/admin/supplies/shelf", Token))).Suppliers);

        await ApiHost.ExpectAsync(
            HttpStatusCode.OK, kitchen.Http.PostAsJsonAsync($"/api/admin/supplies/{cups}/count", new CountRequest(4), ApiHost.Json, Token));
        var history = await ApiHost.ReadAsync<SupplyHistory>(store.Owner.GetAsync($"/api/admin/supplies/{cups}/history", Token));
        Assert.Equal("Caro", history.Entries[0].Person);
        await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, kitchen.Http.GetAsync("/api/admin/supplies", Token));
        await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, store.Counter.Http.GetAsync("/api/admin/purchases", Token));
    }

    private static async Task SellAsync(TestPantry pantry, int quantity)
    {
        var (orderId, items) = await pantry.OrderAsync([.. Enumerable.Repeat(Array.Empty<Guid>(), quantity)]);
        await pantry.FinishAsync(orderId, items);
    }

    /// <summary>Lo que hay siempre es la suma de lo que ha pasado.</summary>
    private static async Task CheckLedgerAsync(TestStore store) =>
        Assert.True(await store.QueryAsync(db => db.Set<Supply>().AllAsync(
            supply => supply.EstimatedStock == db.Set<StockMovement>().Where(movement => movement.SupplyId == supply.Id).Sum(movement => movement.Quantity),
            Token)));
}
