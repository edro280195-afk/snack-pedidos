using System.Net;
using System.Net.Http.Json;
using SnackPedidos.Api.Schedules;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Schedules;

public sealed class OpeningHoursTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    private static DateOnly Today => new StoreClock("America/Matamoros").DateOf(DateTimeOffset.UtcNow);

    [Fact]
    public async Task El_cliente_ve_el_horario_que_puso_la_tienda()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        using var phone = api.OpenBrowser(origin: ApiHost.CustomerOrigin);
        var path = $"/api/public/{store.Shop.Slug}/hours";
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, phone.GetAsync(path, Token));
        var everyDay = Enumerable.Range(0, 7).Select(day => new WeekdayHours(day, new TimeOnly(17, 0), new TimeOnly(1, 0))).ToList();

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, SaveWeekAsync(store, everyDay));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, SaveDayAsync(store, Today.AddDays(1), new SaveSpecialDayRequest()));

        var hours = await ApiHost.ReadAsync<StoreHoursView>(phone.GetAsync(path, Token));
        var clock = new StoreClock(hours.Timezone);
        Assert.Equal(Enumerable.Range(0, 7).Select(Today.AddDays), hours.Days.Select(day => day.Date));
        Assert.Empty(hours.Days[1].Ranges);
        Assert.All(hours.Days.Where((_, index) => index != 1), day =>
            Assert.Equal([new ClockRange(new TimeOnly(17, 0), new TimeOnly(1, 0))], day.Ranges));
        Assert.All(hours.Upcoming, opening => Assert.Equal(TimeSpan.FromHours(8), opening.ClosesAt - opening.OpensAt));
        Assert.DoesNotContain(hours.Upcoming, opening => clock.DateOf(opening.OpensAt) == Today.AddDays(1));
        Assert.Contains(hours.Upcoming, opening => clock.DateOf(opening.OpensAt) == Today.AddDays(2));

        var admin = await ReadAsync(store);
        Assert.Equal((Today, new SpecialDayView(Today.AddDays(1), null, null)), (admin.Today, Assert.Single(admin.SpecialDays)));
    }

    [Fact]
    public async Task Guardar_la_semana_reemplaza_la_anterior_y_no_acepta_horarios_encimados()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        WeekdayHours[] split = [new(1, new TimeOnly(9, 0), new TimeOnly(13, 0)), new(1, new TimeOnly(17, 0), new TimeOnly(23, 0))];
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, SaveWeekAsync(store, split));

        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, SaveWeekAsync(store, [.. split, new(2, new TimeOnly(1, 0), new TimeOnly(1, 0)), new(3, new TimeOnly(0, 30), new TimeOnly(2, 0))]));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, SaveWeekAsync(store, [new(7, new TimeOnly(9, 0), new TimeOnly(13, 0))]));
        Assert.Equal(split, (await ReadAsync(store)).Week);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, SaveWeekAsync(store, []));
        Assert.Empty((await ReadAsync(store)).Week);
    }

    [Fact]
    public async Task Un_dia_especial_se_puede_cambiar_y_quitar()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var date = Today.AddDays(3);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, SaveDayAsync(store, date, new SaveSpecialDayRequest()));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, SaveDayAsync(store, date, new SaveSpecialDayRequest(new TimeOnly(12, 0), new TimeOnly(16, 30))));

        Assert.Equal(new SpecialDayView(date, new TimeOnly(12, 0), new TimeOnly(16, 30)), Assert.Single((await ReadAsync(store)).SpecialDays));

        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, SaveDayAsync(store, date, new SaveSpecialDayRequest(new TimeOnly(12, 0))));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, SaveDayAsync(store, Today.AddDays(-1), new SaveSpecialDayRequest()));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, SaveDayAsync(store, DateOnly.MaxValue, new SaveSpecialDayRequest()));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.DeleteAsync($"/api/admin/hours/special-days/{date:yyyy-MM-dd}", Token));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, store.Owner.DeleteAsync($"/api/admin/hours/special-days/{date:yyyy-MM-dd}", Token));
    }

    private static Task<HttpResponseMessage> SaveWeekAsync(TestStore store, IReadOnlyList<WeekdayHours> week) =>
        store.Owner.PutAsJsonAsync("/api/admin/hours/week", new SaveWeekRequest(week), ApiHost.Json, Token);

    private static Task<HttpResponseMessage> SaveDayAsync(TestStore store, DateOnly date, SaveSpecialDayRequest request) =>
        store.Owner.PutAsJsonAsync($"/api/admin/hours/special-days/{date:yyyy-MM-dd}", request, ApiHost.Json, Token);

    private static Task<OpeningHoursView> ReadAsync(TestStore store) =>
        ApiHost.ReadAsync<OpeningHoursView>(store.Owner.GetAsync("/api/admin/hours", Token));
}
