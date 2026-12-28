using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Administration;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Platform;

/// <summary>De practicar a vender de verdad, y qué pasa cuando se vence.</summary>
public sealed class PlanTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Empezar_la_prueba_da_15_dias_completos_y_deja_atras_la_practica()
    {
        using var store = await TestStore.CreateAsync(api);
        Assert.Equal("day_open", await StartAsync(store, HttpStatusCode.Conflict));
        await CloseAsync(store, store.DayId, leftForNext: 300);
        var before = (long)(await store.Counter.StateAsync())["revision"]!;

        await StartAsync(store);

        var today = DateOf(api.Clock.GetUtcNow());
        var plan = await ReadPlanAsync(store.Owner);
        Assert.Equal((PlanStatus.Trial, false), (plan.Status, plan.IsPractice));
        Assert.Equal((today.AddDays(15), today.AddDays(21)), (plan.LastDay, plan.PausesOn));
        Assert.Equal((299m, 15, 5), (plan.MonthlyPrice, plan.TrialDays, plan.GraceDays));
        Assert.Equal("already_started", await StartAsync(store, HttpStatusCode.Conflict));

        // Las pantallas se enteran, y el primer día de verdad no arranca con dinero que no existe.
        var state = await store.Counter.StateAsync();
        Assert.True((long)state["revision"]! > before);
        Assert.Equal("trial", (string)state["business"]!["planStatus"]!);
        Assert.Equal(0m, (decimal)state["lastDay"]!["leftForNext"]!);
        var dayId = await OpenAsync(store);
        Assert.False(await store.QueryAsync(db => db.Set<Domain.Sales.SalesDay>().Where(day => day.Id == dayId).Select(day => day.IsPractice).SingleAsync(Token)));
    }

    [Fact]
    public async Task No_empieza_con_precios_de_ejemplo_ni_con_el_menu_vacio()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        Assert.Equal("menu_empty", await StartAsync(owner, HttpStatusCode.Conflict));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.PostAsync("/api/admin/catalog/template", null, Token));
        Assert.Equal("sample_prices", await StartAsync(owner, HttpStatusCode.Conflict));

        var catalog = await ReadCatalogAsync(owner);
        var product = catalog.Products[0];
        var extra = catalog.OptionGroups.First(group => group.Kind == OptionGroupKind.Extra).Options[0];
        var removed = catalog.OptionGroups.First(group => group.Kind == OptionGroupKind.Remove).Options[0];
        await ConfirmAsync(owner, HttpStatusCode.BadRequest, [new(product.Id, -1)], []);
        await ConfirmAsync(owner, HttpStatusCode.BadRequest, [new(product.Id, 77)], [new(removed.Id, 5)]);
        await ConfirmAsync(owner, HttpStatusCode.NotFound, [new(Guid.CreateVersion7(), 10)], []);
        Assert.Equal(product.BasePrice, (await ReadCatalogAsync(owner)).Products[0].BasePrice);
        Assert.True((await ReadPlanAsync(owner)).HasSamplePrices);

        await ConfirmAsync(owner, HttpStatusCode.NoContent, [new(product.Id, 77.5m)], [new(extra.Id, 12)]);

        catalog = await ReadCatalogAsync(owner);
        Assert.Equal(77.5m, catalog.Products.Single(entry => entry.Id == product.Id).BasePrice);
        Assert.Equal(12m, catalog.OptionGroups.SelectMany(group => group.Options).Single(option => option.Id == extra.Id).PriceDelta);
        await StartAsync(owner, HttpStatusCode.NoContent);
    }

    /// <summary>La regla más importante del plan: nunca se suspende a media venta.</summary>
    [Fact]
    public async Task Un_negocio_vencido_termina_su_dia_abierto_y_ya_no_abre_otro()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        await StartAsync(store);
        var opened = api.Clock.GetUtcNow();
        var dayId = await OpenAsync(store);

        // Pasan la prueba y los días de gracia con la misma caja abierta.
        api.Clock.Advance(TimeSpan.FromDays(22));
        using var owner = await api.SignInAsync(store.Shop);
        await ApiHost.EnterPinAsync(store.Counter.Http, store.CashierId);
        Assert.Equal(PlanStatus.Suspended, (await ReadPlanAsync(owner)).Status);

        var orderId = Guid.CreateVersion7();
        var itemId = Guid.CreateVersion7();
        await ApplyAsync("order.create", new
        {
            orderId,
            salesDayId = dayId,
            folio = 1,
            publicToken = Rules.ScenarioShop.NewPublicToken(),
            items = new[] { new { itemId, productId = store.ProductId, optionIds = Array.Empty<Guid>(), unitPrice = 50 } },
            payments = new[] { new { paymentId = Guid.CreateVersion7(), method = "cash", amount = 50 } },
        });
        await ApplyAsync("item.setDone", new { orderId, itemId, done = true });
        await ApplyAsync("order.deliver", new { orderId });
        await ApplyAsync("cash.move", new { movementId = Guid.CreateVersion7(), kind = "out", reason = "Hielo", amount = 30 });
        await ApplyAsync("day.close", new { salesDayId = dayId, countedCash = 520, countedCard = 0, countedTransfer = 0, leftForNext = 500 });

        var next = new { salesDayId = Guid.CreateVersion7(), openingCash = 500 };
        Assert.Equal("plan_suspended", await store.Counter.TryAsync(store.CashierId, "day.open", next, api.Clock.GetUtcNow()));

        // Todo se sigue consultando, y lo que se abrió sin internet mientras valía el plan se respeta.
        await ApiHost.ExpectAsync(HttpStatusCode.OK, owner.GetAsync("/api/admin/reports/summary", Token));
        await ApiHost.ExpectAsync(HttpStatusCode.OK, owner.GetAsync($"/api/admin/closings/{dayId}", Token));
        await store.Counter.ApplyAsync(
            store.CashierId, "day.open", new { salesDayId = Guid.CreateVersion7(), openingCash = 500, offline = true }, api.Clock.GetUtcNow());
        Assert.True(opened < api.Clock.GetUtcNow());

        Task ApplyAsync(string type, object payload) => store.Counter.ApplyAsync(store.CashierId, type, payload, api.Clock.GetUtcNow());
    }

    [Fact]
    public async Task En_los_dias_de_gracia_se_abre_normal_y_un_pago_quita_la_pausa()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        await StartAsync(store);
        api.Clock.Advance(TimeSpan.FromDays(17));
        Assert.Equal("past_due", (string)(await store.Counter.StateAsync())["business"]!["planStatus"]!);
        await CloseAsync(store, await OpenAsync(store), leftForNext: 0);

        api.Clock.Advance(TimeSpan.FromDays(5));
        var paused = await store.Counter.StateAsync();
        Assert.Equal("suspended", (string)paused["business"]!["planStatus"]!);
        var change = await api.Platform.RegisterPaymentAsync(
            store.Shop.BusinessId, DateOf(api.Clock.GetUtcNow()).AddDays(30), 299, BusinessService.Console, Token);

        Assert.True(change.Revision > (long)paused["revision"]!);
        Assert.Equal("active", (string)(await store.Counter.StateAsync())["business"]!["planStatus"]!);
        await OpenAsync(store);
    }

    [Fact]
    public async Task Quien_paga_en_practica_sigue_practicando_hasta_que_decide_empezar()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var until = DateOf(api.Clock.GetUtcNow()).AddDays(40);
        await api.Platform.RegisterPaymentAsync(store.Shop.BusinessId, until, 299, BusinessService.Console, Token);
        Assert.Equal((PlanStatus.Practice, until), await ReadAsync());

        await StartAsync(store);

        Assert.Equal((PlanStatus.Active, until), await ReadAsync());

        async Task<(PlanStatus, DateOnly?)> ReadAsync()
        {
            var plan = await ReadPlanAsync(store.Owner);
            return (plan.Status, plan.PaidUntil);
        }
    }

    /// <summary>Una tableta sin internet manda después lo que se practicó: sigue siendo práctica.</summary>
    [Fact]
    public async Task Lo_que_se_abrio_antes_de_empezar_llega_como_practica()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var practicing = api.Clock.GetUtcNow();
        api.Clock.Advance(TimeSpan.FromMinutes(5));
        await StartAsync(store);

        await store.Counter.ApplyAsync(
            store.CashierId, "day.open", new { salesDayId = store.DayId, openingCash = 500, offline = true }, practicing);

        Assert.True((bool)(await store.Counter.StateAsync())["day"]!["isPractice"]!);
    }

    [Fact]
    public async Task El_plan_solo_lo_ve_el_dueno_y_guarda_en_que_paso_va()
    {
        using var store = await TestStore.CreateAsync(api);
        var (_, username, password) = await api.HireAsync(store.Owner, StaffRole.Manager);
        using var manager = await api.SignInAsync(username, password);
        await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, manager.GetAsync("/api/admin/plan", Token));
        await StartAsync(manager, HttpStatusCode.Forbidden);
        await StepAsync(8, HttpStatusCode.BadRequest);
        await StepAsync(3, HttpStatusCode.NoContent);

        var me = await ApiHost.MeAsync(store.Owner);
        var managers = await ApiHost.MeAsync(manager);

        Assert.Equal(new MePlan(PlanStatus.Practice, null, null, false, 3), me.Plan);
        Assert.Null(managers.Plan);
        Assert.True(managers.Business!.IsPractice);

        Task StepAsync(int step, HttpStatusCode expected) => ApiHost.ExpectAsync(
            expected, store.Owner.PutAsJsonAsync("/api/admin/plan/onboarding", new OnboardingRequest(step), Token));
    }

    private static DateOnly DateOf(DateTimeOffset at) => new Domain.Schedules.StoreClock("America/Matamoros").DateOf(at);

    private async Task<Guid> OpenAsync(TestStore store)
    {
        var dayId = Guid.CreateVersion7();
        await store.Counter.ApplyAsync(store.CashierId, "day.open", new { salesDayId = dayId, openingCash = 500 }, api.Clock.GetUtcNow());
        return dayId;
    }

    private Task CloseAsync(TestStore store, Guid dayId, decimal leftForNext) => store.Counter.ApplyAsync(
        store.CashierId,
        "day.close",
        new { salesDayId = dayId, countedCash = 500, countedCard = 0, countedTransfer = 0, leftForNext },
        api.Clock.GetUtcNow());

    private static async Task StartAsync(TestStore store) => await StartAsync(store.Owner, HttpStatusCode.NoContent);

    private static Task<string?> StartAsync(TestStore store, HttpStatusCode expected) => StartAsync(store.Owner, expected);

    private static Task<string?> StartAsync(HttpClient owner, HttpStatusCode expected) =>
        ApiHost.ExpectAsync(expected, owner.PostAsync("/api/admin/plan/start", null, Token));

    private static Task<PlanView> ReadPlanAsync(HttpClient owner) => ApiHost.ReadAsync<PlanView>(owner.GetAsync("/api/admin/plan", Token));

    private static Task<AdminCatalog> ReadCatalogAsync(HttpClient owner) =>
        ApiHost.ReadAsync<AdminCatalog>(owner.GetAsync("/api/admin/catalog", Token));

    private static Task ConfirmAsync(HttpClient owner, HttpStatusCode expected, List<PriceEntry> products, List<PriceEntry> options) =>
        ApiHost.ExpectAsync(expected, owner.PutAsJsonAsync("/api/admin/plan/prices", new ConfirmPricesRequest(products, options), Token));
}
