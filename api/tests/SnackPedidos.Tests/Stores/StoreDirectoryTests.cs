using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Stores;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Stores;

/// <summary>Las tiendas que encuentra cualquiera. Cada prueba usa su propio pedazo del mapa: la base es de todas.</summary>
public sealed class StoreDirectoryTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Solo_aparece_la_que_su_dueno_encendio_y_ya_vende_de_verdad()
    {
        using var store = await TestStore.CreateAsync(api, open: false, name: "Elotes Luna");
        using var phone = new TestPhone(api, store.Shop.Slug);
        const string near = "latitude=20.1&longitude=-100.1";
        Assert.Null((await ReadMineAsync(store)).Store);

        // Encendida pero en práctica: todavía no vende de verdad.
        var data = At(20.1m, -100.1m, "Celaya Uno");
        Assert.Equal(StoreVisibility.Practice, (await SaveAsync(store, data)).Visibility);
        await ExpectHiddenAsync(phone, store.Shop.Slug, near);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.PostAsync("/api/admin/plan/start", null, Token));
        var saved = await SaveAsync(store, data);
        Assert.Equal((StoreVisibility.Visible, $"/{store.Shop.Slug}"), (saved.Visibility, saved.Path));
        Assert.Equal(data with { Phone = "8112345678" }, saved.Store);
        Assert.Equal(store.Shop.Slug, Assert.Single((await FindAsync(phone, near)).Stores).Store.Slug);
        Assert.Equal(new StorePin(store.Shop.Slug, "Elotes Luna", 20.1m, -100.1m, false), Assert.Single(await ReadMapAsync(phone, near)));

        // Al apagarla deja de salir en ese momento, por todos los caminos.
        Assert.Equal(StoreVisibility.Off, (await SaveAsync(store, data with { Listed = false })).Visibility);
        await ExpectHiddenAsync(phone, store.Shop.Slug, near);

        await SaveAsync(store, data);
        await store.EditAsync(db =>
        {
            db.Set<Business>().Single().PlanStatus = PlanStatus.Suspended;
            return Task.CompletedTask;
        });
        Assert.Equal(StoreVisibility.Paused, (await SaveAsync(store, data)).Visibility);
        await ExpectHiddenAsync(phone, store.Shop.Slug, near);
    }

    [Fact]
    public async Task Cada_quien_ve_solo_las_de_su_alrededor_con_las_que_atienden_adelante()
    {
        using var close = await OpenAsync(At(21.1m, -101.0m, "Dolores Mar"));
        using var attending = await OpenAsync(At(21.3m, -101.0m, "Dolores Norte"));
        using var beyond = await OpenAsync(At(21.5m, -101.0m, "Dolores Mar"));
        await attending.Counter.ApplyAsync(attending.CashierId, "day.open", new { salesDayId = attending.DayId, openingCash = 500 });

        using var phone = new TestPhone(api, close.Shop.Slug);
        var around = await FindAsync(phone, "latitude=21.1&longitude=-101.0");
        Assert.Equal([attending.Shop.Slug, close.Shop.Slug], around.Stores.Select(found => found.Store.Slug));
        Assert.Equal((2, 2, "Dolores Mar"), (around.Total, around.InZone, around.City)); // La ciudad es la de la más cercana, aunque atienda otra.
        Assert.Equal([attending.Shop.Slug, close.Shop.Slug], (await ReadMapAsync(phone, "latitude=21.1&longitude=-101.0")).Select(pin => pin.Slug));

        // Buscar no sale de la zona.
        var searched = await FindAsync(phone, "text=dolores%20mar&latitude=21.1&longitude=-101.0");
        Assert.Equal((close.Shop.Slug, 1, 2), (Assert.Single(searched.Stores).Store.Slug, searched.Total, searched.InZone));

        // Donde no hay ninguna no se dice dónde sí.
        var nowhere = await FindAsync(phone, "latitude=27.5&longitude=-112.5");
        Assert.Equal((0, 0, null), (nowhere.Total, nowhere.InZone, nowhere.City));
        Assert.Empty(nowhere.Cravings);
        Assert.Equal(beyond.Shop.Slug, Assert.Single((await FindAsync(phone, "latitude=21.6&longitude=-101.0")).Stores).Store.Slug);
    }

    [Fact]
    public async Task La_mas_cercana_va_primero_aunque_esten_en_la_misma_colonia()
    {
        using var next = await OpenAsync(At(19.523m, -103.5m, "Tuxpan Rojo"));
        using var here = await OpenAsync(At(19.501m, -103.5m, "Tuxpan Rojo"));
        using var phone = new TestPhone(api, here.Shop.Slug);
        Assert.Equal(
            [here.Shop.Slug, next.Shop.Slug],
            (await FindAsync(phone, "latitude=19.5&longitude=-103.5")).Stores.Select(found => found.Store.Slug));
        Assert.Equal(
            [next.Shop.Slug, here.Shop.Slug],
            (await FindAsync(phone, "latitude=19.52&longitude=-103.5")).Stores.Select(found => found.Store.Slug));
    }

    [Theory]
    [InlineData("")]
    [InlineData("text=elote")]
    [InlineData("latitude=21.1")]
    [InlineData("latitude=95&longitude=-101")]
    [InlineData("state=Guanajuato&city=Dolores")]
    public async Task Sin_decir_donde_no_se_ensenan_las_de_todo_el_pais(string where)
    {
        using var client = api.OpenBrowser();
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, client.GetAsync($"/api/public/stores?{where}", Token));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, client.GetAsync($"/api/public/stores/map?{where}", Token));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, client.GetAsync("/api/public/cities", Token));
    }

    [Fact]
    public async Task Se_filtran_por_antojo_segun_lo_que_tienen_hoy()
    {
        using var elotes = await OpenAsync(At(23.1m, -99.1m, "Victoria Seis"));
        using var papas = await OpenAsync(At(23.1m, -99.1m, "Victoria Seis"));
        await papas.EditAsync(async db =>
        {
            var product = await db.Set<Domain.Catalog.Product>().SingleAsync(Token);
            (await db.Set<Domain.Catalog.Category>().SingleAsync(Token)).Name = "Lo de siempre";
            product.Name = "Papitas locas";
            product.BasePrice = 65;
        });
        await SaveAsync(papas, At(23.1m, -99.1m, "Victoria Seis"));

        using var phone = new TestPhone(api, elotes.Shop.Slug);
        const string where = "latitude=23.1&longitude=-99.1";
        Assert.Equal(["elotes", "papas"], (await FindAsync(phone, where)).Cravings);
        var found = Assert.Single((await FindAsync(phone, $"{where}&craving=papas")).Stores);
        Assert.Equal((papas.Shop.Slug, 65m), (found.Store.Slug, found.Store.FromPrice));
        Assert.Equal((0, 2), await FindAsync(phone, $"{where}&craving=fresas") is var none ? (none.Total, none.InZone) : default);
        Assert.Single(await ReadMapAsync(phone, $"{where}&craving=papas"));
    }

    [Fact]
    public async Task La_portada_es_una_foto_acostada_y_de_la_misma_tienda()
    {
        var data = At(17.5m, -94.5m, "Jáltipan");
        using var store = await OpenAsync(data);
        using var other = await OpenAsync(data);
        var (wide, tall, foreign) = (await AddPhotoAsync(store, 1600, 900), await AddPhotoAsync(store, 900, 1200), await AddPhotoAsync(other, 1600, 900));

        Assert.Equal(wide, (await SaveAsync(store, data with { CoverId = wide })).Store?.CoverId);
        using var phone = new TestPhone(api, store.Shop.Slug);
        Assert.Equal(wide, (await ReadPageAsync(phone, store)).Store.CoverId);

        foreach (var wrong in new[] { tall, foreign, Guid.NewGuid() })
        {
            await ApiHost.ExpectAsync(
                HttpStatusCode.BadRequest, store.Owner.PutAsJsonAsync("/api/admin/storefront", data with { CoverId = wrong }, Token));
        }

        await SaveAsync(store, data);
        Assert.Null((await ReadPageAsync(phone, store)).Store.CoverId);
    }

    [Fact]
    public async Task Se_buscan_por_nombre_y_antojo_como_escribe_la_gente()
    {
        using var store = await OpenAsync(At(18.5m, -96.5m, "Córdoba Azul"));
        await store.EditAsync(async db =>
        {
            var product = await db.Set<Domain.Catalog.Product>().SingleAsync(Token);
            product.Name = "Tostiárboles preparados";
            db.Add(new Domain.Catalog.Product { CategoryId = product.CategoryId, Name = "Guardado zarzamora", BasePrice = 10, Available = false });
        });
        await SaveAsync(store, At(18.5m, -96.5m, "Córdoba Azul"));
        using var phone = new TestPhone(api, store.Shop.Slug);
        const string near = "latitude=18.5&longitude=-96.5";

        var found = Assert.Single((await FindAsync(phone, $"text=tostiarbol%20cordoba&{near}")).Stores);
        Assert.Equal((store.Shop.Slug, "Tostiárboles preparados"), (found.Store.Slug, Assert.Single(found.Matches)));
        Assert.Single((await FindAsync(phone, $"text=TOSTIÁRBOLES&{near}")).Stores);
        Assert.Empty((await FindAsync(phone, $"text=tostiarboles%20monterrey&{near}")).Stores);
        Assert.Empty((await FindAsync(phone, $"text=zarzamora&{near}")).Stores);
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, phone.Http.GetAsync($"/api/public/stores?{near}&text={new string('a', 81)}", Token));
    }

    [Fact]
    public async Task Van_de_veinte_en_veinte_y_el_mapa_las_trae_juntas()
    {
        var stores = new List<TestStore>();
        foreach (var number in Enumerable.Range(0, StoreDirectory.PageSize + 1))
        {
            stores.Add(await OpenAsync(At(16.0m + (number / 1000m), -92.0m, "Comitán Lleno")));
        }

        using var phone = new TestPhone(api, stores[0].Shop.Slug);
        const string where = "text=comitan%20lleno&latitude=16&longitude=-92";
        var (first, second) = (await FindAsync(phone, where), await FindAsync(phone, $"{where}&skip={StoreDirectory.PageSize}"));
        Assert.Equal((StoreDirectory.PageSize, 1, stores.Count), (first.Stores.Count, second.Stores.Count, second.Total));
        Assert.Equal(stores.Select(store => store.Shop.Slug), first.Stores.Concat(second.Stores).Select(found => found.Store.Slug));
        Assert.Equal(stores.Count, (await ReadMapAsync(phone, where)).Count);
        stores.ForEach(store => store.Dispose());
    }

    [Fact]
    public async Task Dice_si_hay_alguien_y_hasta_que_hora_abre()
    {
        using var store = await OpenAsync(At(22.5m, -102.0m, "Zacatecas Dos"));
        using var phone = new TestPhone(api, store.Shop.Slug);
        var closed = (await ReadPageAsync(phone, store)).Store;
        Assert.False(closed.Attending);
        Assert.Empty(closed.Upcoming);

        await store.Counter.ApplyAsync(store.CashierId, "day.open", new { salesDayId = store.DayId, openingCash = 500 });
        await store.EditAsync(db =>
        {
            db.AddRange(Enumerable.Range(0, 7).Select(day => new BusinessHours { Weekday = (DayOfWeek)day, OpensAt = new(17, 0), ClosesAt = new(1, 0), ClosesNextDay = true }));
            return Task.CompletedTask;
        });
        var open = (await ReadPageAsync(phone, store)).Store;
        Assert.True(open.Attending);
        Assert.Equal(8, (open.Upcoming[0].ClosesAt - open.Upcoming[0].OpensAt).TotalHours);
    }

    [Fact]
    public async Task Ensena_el_menu_sin_lo_agotado_y_nada_que_sea_de_la_tienda()
    {
        using var store = await OpenAsync(At(24.0m, -104.0m, "Durango Tres"));
        await store.Counter.ApplyAsync(store.CashierId, "day.open", new { salesDayId = store.DayId, openingCash = 743 });
        await store.EditAsync(db =>
        {
            db.Set<Domain.Catalog.Product>().Single().Cost = 28.37m;
            return Task.CompletedTask;
        });
        var (order, _) = await store.SellAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);

        var page = await ReadPageAsync(phone, store);
        Assert.Equal((50m, "8112345678"), (Assert.Single(page.Menu.Products).BasePrice, page.Phone));
        Assert.Equal("elote-en-vaso", Assert.Single(page.Store.Highlights).ArtKey);

        var raw = await phone.Http.GetStringAsync($"/api/public/{store.Shop.Slug}/store", Token)
            + await phone.Http.GetStringAsync("/api/public/stores?latitude=24&longitude=-104", Token);
        foreach (var secret in new[] { "28.37", "743", "\"Ana\"", "cost", order.ToString(), store.CashierId.ToString(), store.OwnerId.ToString(), store.Shop.Owner })
        {
            Assert.DoesNotContain(secret, raw, StringComparison.OrdinalIgnoreCase);
        }

        await store.Counter.ApplyAsync(store.CashierId, "product.setAvailable", new { productId = store.ProductId, available = false });
        var empty = await ReadPageAsync(phone, store);
        Assert.Empty(empty.Menu.Products);
        Assert.Empty(empty.Menu.Categories);
        Assert.Empty(empty.Store.Highlights);
    }

    [Theory]
    [InlineData("", "Jalisco", "Tepa", 20.8, -102.7, null, "calle")]
    [InlineData("Juárez 10, Centro", "Texas", "Tepa", 20.8, -102.7, null, "estado")]
    [InlineData("Juárez 10, Centro", "Jalisco", " ", 20.8, -102.7, null, "ciudad")]
    [InlineData("Juárez 10, Centro", "Jalisco", "Tepa", -102.7, 20.8, null, "México")]
    [InlineData("Juárez 10, Centro", "Jalisco", "Tepa", 20.8, -102.7, "123", "10 números")]
    public async Task Explica_que_falta(string address, string state, string city, double latitude, double longitude, string? phone, string expected)
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        using var response = await store.Owner.PutAsJsonAsync(
            "/api/admin/storefront", new StorefrontData(true, address, state, city, (decimal)latitude, (decimal)longitude, phone), Token);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(expected, await response.Content.ReadAsStringAsync(Token), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Solo_el_dueno_decide_si_aparece()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var (_, username, password) = await api.HireAsync(store.Owner, StaffRole.Manager);
        using var manager = await api.SignInAsync(username, password);
        await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, manager.GetAsync("/api/admin/storefront", Token));
        await ApiHost.ExpectAsync(
            HttpStatusCode.Forbidden, manager.PutAsJsonAsync("/api/admin/storefront", At(20.5m, -103.0m, "Tepa"), Token));
    }

    private static StorefrontData At(decimal latitude, decimal longitude, string city) =>
        new(true, "Hidalgo 120, Centro", "Guanajuato", city, latitude, longitude, "81 1234 5678");

    /// <summary>Una tienda que ya terminó de practicar y aparece.</summary>
    private async Task<TestStore> OpenAsync(StorefrontData data)
    {
        var store = await TestStore.CreateAsync(api, open: false);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.PostAsync("/api/admin/plan/start", null, Token));
        Assert.Equal(StoreVisibility.Visible, (await SaveAsync(store, data)).Visibility);
        return store;
    }

    /// <summary>Una foto ya publicada, sin pasar por el almacén.</summary>
    private static async Task<Guid> AddPhotoAsync(TestStore store, int width, int height)
    {
        var photo = new Domain.Catalog.Photo { Status = Domain.Catalog.PhotoStatus.Ready, DominantColor = "#c8a24b", Width = width, Height = height };
        await store.EditAsync(db =>
        {
            db.Add(photo);
            return Task.CompletedTask;
        });
        return photo.Id;
    }

    private static Task<StorefrontView> ReadMineAsync(TestStore store) =>
        ApiHost.ReadAsync<StorefrontView>(store.Owner.GetAsync("/api/admin/storefront", Token));

    private static Task<StorefrontView> SaveAsync(TestStore store, StorefrontData data) =>
        ApiHost.ReadAsync<StorefrontView>(store.Owner.PutAsJsonAsync("/api/admin/storefront", data, Token));

    private static Task<StoreList> FindAsync(TestPhone phone, string where) =>
        ApiHost.ReadAsync<StoreList>(phone.Http.GetAsync($"/api/public/stores?{where}", Token));

    private static Task<StorePage> ReadPageAsync(TestPhone phone, TestStore store) =>
        ApiHost.ReadAsync<StorePage>(phone.Http.GetAsync($"/api/public/{store.Shop.Slug}/store", Token));

    private static Task<List<StorePin>> ReadMapAsync(TestPhone phone, string where) =>
        ApiHost.ReadAsync<List<StorePin>>(phone.Http.GetAsync($"/api/public/stores/map?{where}", Token));

    private static async Task ExpectHiddenAsync(TestPhone phone, string slug, string near)
    {
        Assert.Equal(0, (await FindAsync(phone, near)).InZone);
        Assert.Empty(await ReadMapAsync(phone, near));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, phone.Http.GetAsync($"/api/public/{slug}/store", Token));
    }
}
