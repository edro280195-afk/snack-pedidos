using System.Net.Http.Json;
using System.Text.Json.Nodes;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Supplies;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Supplies;

/// <summary>Los insumos de una tienda de prueba, por las mismas rutas que usan las pantallas.</summary>
internal sealed class TestPantry(ApiHost api, TestStore store)
{
    private int _folio;

    public Guid ChoiceId { get; } = Guid.CreateVersion7();
    public Guid LargeId { get; } = Guid.CreateVersion7();
    public Guid WithoutId { get; } = Guid.CreateVersion7();
    public Guid ChipsId { get; } = Guid.CreateVersion7();

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private HttpClient Owner => store.Owner;

    /// <summary>Tamaño "Grande", "Sin crema" y unas papas de las que nadie ha dicho cuánto llevan.</summary>
    public Task AddMenuAsync() => store.EditAsync(db =>
    {
        var remove = new OptionGroup { Name = "Quitar", Kind = OptionGroupKind.Remove, MaxSelect = 5 };
        db.Add(new OptionGroup { Id = ChoiceId, Name = "Tamaño", Kind = OptionGroupKind.Choice, MinSelect = 1, MaxSelect = 1 });
        db.Add(remove);
        db.Add(new OptionItem { OptionGroupId = ChoiceId, Name = "Chico", IsDefault = true });
        db.Add(new OptionItem { Id = LargeId, OptionGroupId = ChoiceId, Name = "Grande", PriceDelta = 15, SortOrder = 1 });
        db.Add(new OptionItem { Id = WithoutId, OptionGroupId = remove.Id, Name = "Crema" });
        db.Add(new Product { Id = ChipsId, CategoryId = store.CategoryId, Name = "Papas", BasePrice = 30 });
        db.Add(new ProductOptionGroup { ProductId = store.ProductId, OptionGroupId = ChoiceId });
        db.Add(new ProductOptionGroup { ProductId = store.ProductId, OptionGroupId = remove.Id, SortOrder = 1 });
        return Task.CompletedTask;
    });

    public async Task<Guid> AddAsync(
        string name, decimal stock, decimal minimum = 0, SupplyUnit unit = SupplyUnit.Piece, string? pack = null, decimal? packQuantity = null)
    {
        var request = new SaveSupplyRequest(name, unit, minimum, pack, packQuantity, stock);
        return (await ApiHost.ReadAsync<CreatedResponse>(PostAsync("supplies", request))).Id;
    }

    public Task ProductUsesAsync(Guid productId, params (Guid SupplyId, decimal Quantity)[] lines) => RecipeAsync("products", productId, lines);

    public Task OptionUsesAsync(Guid optionId, params (Guid SupplyId, decimal Quantity)[] lines) => RecipeAsync("options", optionId, lines);

    public Task<AdminSupplies> ReadAsync() => ApiHost.ReadAsync<AdminSupplies>(Owner.GetAsync("/api/admin/supplies", Token));

    public async Task<decimal> StockOfAsync(Guid id) => (await ReadAsync()).Supplies.Single(supply => supply.Id == id).Estimated;

    public async Task<StockAlertView?> AlertOfAsync(Guid id) => (await ReadAsync()).Alerts.SingleOrDefault(alert => alert.SupplyId == id);

    public Task<HttpResponseMessage> PostAsync(string path, object body) => Owner.PostAsJsonAsync($"/api/admin/{path}", body, ApiHost.Json, Token);

    public Task<HttpResponseMessage> PutAsync(string path, object body) => Owner.PutAsJsonAsync($"/api/admin/{path}", body, ApiHost.Json, Token);

    public Task<CountResponse> CountAsync(Guid id, decimal quantity) =>
        ApiHost.ReadAsync<CountResponse>(PostAsync($"supplies/{id}/count", new CountRequest(quantity)));

    public Task AnswerAsync(Guid alertId, StockAnswer answer) =>
        ApiHost.ExpectAsync(System.Net.HttpStatusCode.NoContent, PostAsync($"stock-alerts/{alertId}/resolve", new ResolveAlertRequest(answer)));

    /// <summary>Un pedido con estos productos, todavía sin preparar.</summary>
    public async Task<(Guid OrderId, Guid[] ItemIds)> OrderAsync(params Guid[][] optionsOfEach) =>
        await OrderAsync(store.ProductId, optionsOfEach);

    public async Task<(Guid OrderId, Guid[] ItemIds)> OrderAsync(Guid productId, params Guid[][] optionsOfEach)
    {
        var orderId = Guid.CreateVersion7();
        var items = Array.ConvertAll(optionsOfEach, options => (Id: Guid.CreateVersion7(), Options: options));
        await store.Counter.ApplyAsync(store.CashierId, "order.create", new
        {
            orderId,
            salesDayId = DayId,
            folio = ++_folio,
            publicToken = Rules.ScenarioShop.NewPublicToken(),
            customerName = "Ana",
            items = Array.ConvertAll(items, item => new { itemId = item.Id, productId, optionIds = item.Options, unitPrice = 50 }),
            payments = Array.Empty<object>(),
        }, api.Clock.GetUtcNow());
        return (orderId, Array.ConvertAll(items, item => item.Id));
    }

    /// <summary>El día en curso. Cambia al cerrar y volver a abrir.</summary>
    public Guid DayId { get; private set; } = store.DayId;

    public Task DoAsync(string type, object payload, DateTimeOffset? at = null) =>
        store.Counter.ApplyAsync(store.CashierId, type, payload, at ?? api.Clock.GetUtcNow());

    public async Task FinishAsync(Guid orderId, Guid[] itemIds, bool done = true)
    {
        if (itemIds.Length == 0)
        {
            return;
        }

        CommandEnvelope[] commands =
        [
            .. itemIds.Select(itemId => TestTablet.Command(store.CashierId, "item.setDone", new { orderId, itemId, done }, api.Clock.GetUtcNow())),
        ];
        Assert.All((await store.Counter.SendAsync(commands)).Results, result => Assert.Equal(CommandStatus.Applied, result.Status));
    }

    /// <summary>Entrega y cobra todo, hace el corte y abre el día siguiente.</summary>
    public async Task StartNextDayAsync()
    {
        foreach (var order in (await store.Counter.StateAsync())["orders"]!.AsArray().Select(order => order!.AsObject()))
        {
            var orderId = order["id"]!.GetValue<Guid>();
            var pending = order["items"]!.AsArray()
                .Where(item => item!["doneAt"] is null && item["cancelledAt"] is null)
                .Select(item => item!["id"]!.GetValue<Guid>());
            await FinishAsync(orderId, [.. pending]);
            if (order["balance"]!.GetValue<decimal>() is var amount and > 0)
            {
                await DoAsync("payment.add", new { orderId, paymentId = Guid.CreateVersion7(), kind = "payment", method = "cash", amount });
            }

            if (order["status"]!.GetValue<string>() is "open" or "ready")
            {
                await DoAsync("order.deliver", new { orderId });
            }
        }

        await DoAsync("day.close", new
        {
            salesDayId = DayId,
            countedCash = 0,
            countedCard = 0,
            countedTransfer = 0,
            leftForNext = 0,
            differenceReason = "Prueba",
        });
        api.Clock.Advance(TimeSpan.FromSeconds(1));
        DayId = Guid.CreateVersion7();
        await DoAsync("day.open", new { salesDayId = DayId, openingCash = 0 });
    }

    public async Task<JsonArray> AlertsAtAsync(TestTablet tablet) => (await tablet.StateAsync())["stockAlerts"]!.AsArray();

    private Task RecipeAsync(string owner, Guid id, (Guid SupplyId, decimal Quantity)[] lines) => ApiHost.ExpectAsync(
        System.Net.HttpStatusCode.NoContent,
        PutAsync($"recipes/{owner}/{id}", new SaveRecipeRequest([.. lines.Select(line => new RecipeAmount(line.SupplyId, line.Quantity))])));
}
