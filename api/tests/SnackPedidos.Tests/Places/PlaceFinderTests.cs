using System.Net;
using System.Net.Http.Json;
using SnackPedidos.Api.Places;
using SnackPedidos.Api.Stores;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Places;

public sealed class PlaceFinderTests(ApiHost api) : IClassFixture<ApiHost>
{
    private const string Street = """
        "type":"street","name":"Boulevard Hidalgo","city":"Reynosa","county":"Reynosa","state":"Tamaulipas","countrycode":"MX"
        """;

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Pone_primero_la_calle_que_buscan_y_le_agrega_el_numero()
    {
        api.Places.Answer(
            "q=Hidalgo 500 Reynosa",
            PlaceBook.Place(-98.4, 26.0, """
                "type":"street","name":"Autopista Monterrey","district":"Loma Bonita","city":"Reynosa","state":"Tamaulipas","countrycode":"MX"
                """),
            PlaceBook.Place(-98.23, 26.1, """
                "type":"street","name":"Hidalgo 500 Reynosa Bridge","city":"Hidalgo","state":"Texas","countrycode":"US"
                """));
        api.Places.Answer("layer=street&q=Hidalgo Reynosa", PlaceBook.Place(-98.2912344, 26.0712344, Street));

        var found = await SearchAsync("Hidalgo 500 Reynosa");
        Assert.Equal(
            new PlaceView(
                "Boulevard Hidalgo 500", "Reynosa, Tamaulipas", "Boulevard Hidalgo 500", "Reynosa", "Tamaulipas", 26.071234m, -98.291234m, PlaceKind.Street),
            found[0]);
        Assert.Equal(["Boulevard Hidalgo 500", "Autopista Monterrey 500"], found.Select(place => place.Title));
    }

    [Fact]
    public async Task Encuentra_comercios_y_colonias_con_su_ciudad()
    {
        api.Places.Answer(
            "q=City Club",
            PlaceBook.Place(-98.3, 26.05, """
                "type":"house","name":"City Club","street":"Fuente de Diana","housenumber":"12","district":"Las Fuentes","city":"Reynosa","state":"Tamaulipas","countrycode":"MX"
                """),
            PlaceBook.Place(-86.85, 21.16, """
                "type":"district","name":"Supermanzana 20","county":"Distrito 4","state":"Quintana Roo","countrycode":"MX"
                """),
            PlaceBook.Place(-99.13, 19.43, """
                "type":"district","name":"Roma Norte","county":"Municipio de Prueba","state":"Estado de México","countrycode":"MX"
                """));

        var found = await SearchAsync("City Club");
        Assert.Equal(("City Club", "Fuente de Diana 12, Las Fuentes, Reynosa, Tamaulipas", PlaceKind.Spot), (found[0].Title, found[0].Detail, found[0].Kind));
        Assert.Equal("Fuente de Diana 12, Las Fuentes", found[0].Address);
        Assert.Equal((null, "Quintana Roo", PlaceKind.Area), (found[1].City, found[1].State, found[1].Kind));
        Assert.Equal(("Prueba", "Estado de México", "Roma Norte"), (found[2].City, found[2].State, found[2].Address));
    }

    [Fact]
    public async Task Una_calle_que_se_llama_como_un_estado_no_cambia_de_estado()
    {
        api.Places.Answer("q=Chihuahua", PlaceBook.Place(-98.3, 26.05, """
            "type":"street","name":"Chihuahua","city":"Reynosa","state":"Tamaulipas","countrycode":"MX"
            """));
        var place = Assert.Single(await SearchAsync("Chihuahua"));
        Assert.Equal(("Chihuahua", "Reynosa, Tamaulipas", "Tamaulipas"), (place.Title, place.Detail, place.State));
    }

    [Fact]
    public async Task Busca_cerca_del_negocio_y_no_pregunta_dos_veces_lo_mismo()
    {
        api.Places.Answer("q=Plaza Repetida", PlaceBook.Place(-98.3, 26.05, Street));
        using var owner = await api.SignInAsync(await api.CreateShopAsync());
        foreach (var (latitude, longitude) in new[] { (26.0712m, -98.2934m), (26.1m, -98.3m) })
        {
            var front = new StorefrontData(false, "Hidalgo 120, Centro", "Tamaulipas", "Reynosa", latitude, longitude, null);
            await ApiHost.ExpectAsync(HttpStatusCode.OK, owner.PutAsJsonAsync("/api/admin/storefront", front, Token));
            await ApiHost.ExpectAsync(HttpStatusCode.OK, owner.GetAsync("/api/admin/places?text=Plaza%20Repetida", Token));
        }

        var asked = Assert.Single(
            api.Places.Asked,
            question => question.Contains("Plaza Repetida", StringComparison.Ordinal) && !question.Contains("layer=city", StringComparison.Ordinal));
        Assert.Contains("&lat=26.1&lon=-98.3", asked, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Primero_lo_cercano_y_al_final_la_ciudad_que_se_llama_asi()
    {
        static string At(double longitude, double latitude, string type, string name, string city, string state) => PlaceBook.Place(
            longitude, latitude, $"\"type\":\"{type}\",\"name\":\"{name}\",\"city\":\"{city}\",\"state\":\"{state}\",\"countrycode\":\"MX\"");
        api.Places.Answer(
            "q=Saltillo",
            [
                At(-101.0, 25.4, "state", "Saltillo", "Saltillo", "Coahuila"),
                At(-100.3, 25.7, "street", "Saltillo", "Guadalupe", "Nuevo León"),
                .. Enumerable.Range(1, 6).Select(number => At(-98.3, 26.05, "street", $"Privada {number} Saltillo", "Reynosa", "Tamaulipas")),
            ]);
        api.Places.Answer("layer=city&q=Saltillo", At(-101.0, 25.4, "city", "Saltillo", "Saltillo", "Coahuila"));
        using var phone = new TestPhone(api, "cualquiera");
        var found = await ApiHost.ReadAsync<List<PlaceView>>(
            phone.Http.PostAsJsonAsync("/api/public/places", new CustomerSearch("Saltillo", 26.07, -98.29), Token));
        Assert.Equal(["Reynosa", "Reynosa", "Reynosa", "Reynosa", "Reynosa", "Saltillo"], found.Select(place => place.City));
        Assert.Equal(("Saltillo", "Coahuila", PlaceKind.Area), (found[^1].Title, found[^1].Detail, found[^1].Kind));

        // Sin saber dónde está no hay nada que adelantar.
        var anywhere = await ApiHost.ReadAsync<List<PlaceView>>(
            phone.Http.PostAsJsonAsync("/api/public/places", new CustomerSearch("Saltillo", null, null), Token));
        Assert.Equal("Guadalupe", anywhere[0].City);
    }

    [Fact]
    public async Task Dice_que_hay_en_un_punto()
    {
        api.Places.Answer("/reverse?limit=1&lat=26.07&lon=-98.29", PlaceBook.Place(-98.29, 26.07, Street));
        using var owner = await api.SignInAsync(await api.CreateShopAsync());
        var place = await ApiHost.ReadAsync<PlaceView>(owner.GetAsync("/api/admin/places/at?latitude=26.07&longitude=-98.29", Token));
        Assert.Equal(("Boulevard Hidalgo", "Reynosa", "Tamaulipas"), (place.Address, place.City, place.State));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.GetAsync("/api/admin/places/at?latitude=20&longitude=-100", Token));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, owner.GetAsync("/api/admin/places/at?latitude=40&longitude=-3", Token));
    }

    [Fact]
    public async Task Si_el_buscador_falla_lo_dice_y_no_se_cae()
    {
        using var owner = await api.SignInAsync(await api.CreateShopAsync());
        Assert.Equal("unavailable", await ApiHost.ExpectAsync(HttpStatusCode.ServiceUnavailable, owner.GetAsync("/api/admin/places?text=se%20cayó", Token)));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, owner.GetAsync("/api/admin/places?text=ab", Token));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, owner.GetAsync($"/api/admin/places?text={new string('a', 81)}", Token));
    }

    [Fact]
    public async Task Lo_usa_quien_administra_y_nadie_mas()
    {
        using var owner = await api.SignInAsync(await api.CreateShopAsync());
        var (_, username, password) = await api.HireAsync(owner, StaffRole.Manager);
        using var manager = await api.SignInAsync(username, password);
        await ApiHost.ExpectAsync(HttpStatusCode.OK, manager.GetAsync("/api/admin/places?text=Hidalgo", Token));
        using var stranger = api.OpenBrowser();
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, stranger.GetAsync("/api/admin/places?text=Hidalgo", Token));
    }

    [Fact]
    public async Task El_cliente_busca_su_direccion_sin_cuenta_y_sin_dejarla_en_el_enlace()
    {
        api.Places.Answer("q=Colonia Longoria", PlaceBook.Place(-98.28, 26.08, Street));
        using var customer = new TestPhone(api, "cualquiera");
        var phone = customer.Http;
        var found = await ApiHost.ReadAsync<List<PlaceView>>(
            phone.PostAsJsonAsync("/api/public/places", new CustomerSearch("Colonia Longoria", 26.09, -98.28), Token));
        Assert.Equal("Reynosa", Assert.Single(found).City);
        Assert.Contains(
            api.Places.Asked,
            question => question.Contains("Longoria", StringComparison.Ordinal) && question.Contains("&lat=26.1&lon=-98.3", StringComparison.Ordinal));

        // Sin haber dicho dónde estaba, o con un punto que no existe, también busca.
        foreach (var latitude in new double?[] { null, 900 })
        {
            await ApiHost.ExpectAsync(
                HttpStatusCode.OK, phone.PostAsJsonAsync("/api/public/places", new CustomerSearch("Colonia Longoria", latitude, -98.28), Token));
        }

        Assert.DoesNotContain(api.Places.Asked, question => question.Contains("lat=900", StringComparison.Ordinal));
        await ApiHost.ExpectAsync(
            HttpStatusCode.ServiceUnavailable, phone.PostAsJsonAsync("/api/public/places", new CustomerSearch("se cayó", null, null), Token));
        foreach (var wrong in new[] { null, "ab", new string('a', 81) })
        {
            await ApiHost.ExpectAsync(
                HttpStatusCode.BadRequest, phone.PostAsJsonAsync("/api/public/places", new CustomerSearch(wrong, null, null), Token));
        }
    }

    private async Task<List<PlaceView>> SearchAsync(string text)
    {
        using var owner = await api.SignInAsync(await api.CreateShopAsync());
        return await ApiHost.ReadAsync<List<PlaceView>>(owner.GetAsync($"/api/admin/places?text={Uri.EscapeDataString(text)}", Token));
    }
}
