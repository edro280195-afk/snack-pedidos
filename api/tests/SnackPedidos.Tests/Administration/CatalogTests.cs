using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Administration;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Catalog;
using SnackPedidos.Infrastructure.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Administration;

public sealed class CatalogTests(ApiHost api) : IClassFixture<ApiHost>
{
    private const string Menu = "/api/admin/catalog";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task La_plantilla_llena_un_menu_vacio_una_sola_vez()
    {
        using var owner = await api.SignInAsync(await api.CreateShopAsync());

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.PostAsync($"{Menu}/template", null, Token));
        await ApiHost.ExpectAsync(HttpStatusCode.Conflict, owner.PostAsync($"{Menu}/template", null, Token));

        var menu = await ReadAsync(owner);
        Assert.Equal(
            [
                "Papas preparadas: Tostitos preparados 75, Tostielote 85, Papas con todo 80",
                "Elotes: Elote en vaso 55, Elote entero 45",
                "Maruchan y nachos: Maruchan preparada 70, Nachos 60",
                "Fresas y postres: Fresas con crema 75, Mango con crema 75",
                "Bebidas: Agua fresca 35, Chamoyada 65, Frappé 70",
            ],
            menu.Categories.Select(category => $"{category.Name}: " + string.Join(", ", menu.Products
                .Where(product => product.CategoryId == category.Id)
                .Select(product => $"{product.Name} {product.BasePrice:0.##}"))));
        Assert.All(menu.Categories, category => Assert.Contains(category.ArtKey, CategoryArt.Keys));
        Assert.All(menu.OptionGroups, group => Assert.Null(CatalogRules.FindProblem(
            group.Kind, group.MaxSelect, [.. group.Options.Select(option => new OptionDraft(option.Name, option.PriceDelta, option.IsDefault))])));
    }

    [Fact]
    public async Task Un_negocio_puede_nacer_con_la_plantilla()
    {
        var username = ApiHost.Unique("duena");
        var created = await api.Platform.CreateAsync(
            new NewBusiness("Papas Sol", ApiHost.Unique("tienda"), "America/Tijuana", username, "Ana", MenuTemplate.Snack), Token);
        await api.ReplaceTemporaryPasswordAsync(username, created.TemporaryPassword!, "Mazorca-dulce-9");
        using var owner = await api.SignInAsync(username, "Mazorca-dulce-9");

        Assert.Equal(12, (await ReadAsync(owner)).Products.Count);
    }

    [Fact]
    public async Task El_costo_se_guarda_para_el_dueno_y_no_sale_a_las_tabletas_ni_al_cliente()
    {
        using var store = await TestStore.CreateAsync(api);
        var category = await CreateAsync(store.Owner, "categories", new SaveCategoryRequest("Bebidas", "chamoyada"));
        var product = await CreateAsync(store.Owner, "products", new SaveProductRequest(category, "Chamoyada", 65, [], Cost: 22.50m));

        Assert.Equal(22.50m, (await ReadAsync(store.Owner)).Products.Single(entry => entry.Id == product).Cost);
        var catalog = (await store.Counter.StateAsync())["catalog"]!;
        Assert.All(catalog["products"]!.AsArray(), entry => Assert.False(entry!.AsObject().ContainsKey("cost")));

        await PutAsync(store.Owner, $"products/{product}", new SaveProductRequest(category, "Chamoyada", 65, []));
        Assert.Null((await ReadAsync(store.Owner)).Products.Single(entry => entry.Id == product).Cost);
        foreach (var cost in new[] { -1m, 10_001m, 1.005m })
        {
            await ApiHost.ExpectAsync(
                HttpStatusCode.BadRequest,
                store.Owner.PutAsJsonAsync($"{Menu}/products/{product}", new SaveProductRequest(category, "Chamoyada", 65, [], Cost: cost), ApiHost.Json, Token));
        }
    }

    [Fact]
    public async Task Lo_que_se_guarda_en_el_menu_llega_solo_a_las_tabletas()
    {
        using var store = await TestStore.CreateAsync(api);
        var before = (await store.Counter.PingAsync()).Revision;

        var category = await CreateAsync(store.Owner, "categories", new SaveCategoryRequest(" Bebidas ", "chamoyada"));
        var size = await CreateAsync(store.Owner, "option-groups", new SaveOptionGroupRequest(
            "Tamaño", OptionGroupKind.Choice, [new(null, "Chico", 0, true), new(null, "Grande", 25)]));
        var product = await CreateAsync(store.Owner, "products", new SaveProductRequest(category, "Chamoyada", 65.50m, [size]));

        var state = await store.Counter.StateAsync($"changes?since={before}");
        var catalog = state["catalog"]!;
        Assert.Contains(catalog["categories"]!.AsArray(), entry => (string?)entry!["name"] == "Bebidas");
        var shown = Assert.Single(catalog["products"]!.AsArray(), entry => (string?)entry!["id"] == product.ToString())!;
        Assert.Equal(65.50m, (decimal)shown["basePrice"]!);
        Assert.Equal(size.ToString(), (string?)Assert.Single(shown["optionGroupIds"]!.AsArray()));
        var group = Assert.Single(catalog["optionGroups"]!.AsArray(), entry => (string?)entry!["id"] == size.ToString())!;
        Assert.Equal((1, 1), ((int)group["minSelect"]!, (int)group["maxSelect"]!));

        // Sin más cambios, el menú ya no vuelve a viajar.
        Assert.Null((await store.Counter.StateAsync($"changes?since={(long)state["revision"]!}"))["catalog"]);
    }

    [Fact]
    public async Task Cambiar_el_precio_no_borra_el_agotado_que_se_marco_mientras_tanto()
    {
        using var store = await TestStore.CreateAsync(api);
        var newPrice = new SaveProductRequest(store.CategoryId, "Elote", 91, [store.OptionGroupId]);
        async Task<AdminProduct> SavedAsync() => (await ReadAsync(store.Owner)).Products.Single(product => product.Id == store.ProductId);

        await store.Counter.ApplyAsync(store.CashierId, "product.setAvailable", new { productId = store.ProductId, available = false });
        await PutAsync(store.Owner, $"products/{store.ProductId}", newPrice);
        var saved = await SavedAsync();
        Assert.Equal((91m, false), (saved.BasePrice, saved.Available));

        // Si el dueño sí toca la casilla, manda lo que dijo.
        await PutAsync(store.Owner, $"products/{store.ProductId}", newPrice with { Available = true });
        Assert.True((await SavedAsync()).Available);
    }

    [Fact]
    public async Task Cambiar_el_menu_no_cambia_lo_que_ya_se_pidio()
    {
        using var store = await TestStore.CreateAsync(api);
        var (orderId, itemId) = (Guid.CreateVersion7(), Guid.CreateVersion7());
        await PutAsync(store.Owner, $"products/{store.ProductId}", new SaveProductRequest(store.CategoryId, "Elote", 50, [store.OptionGroupId]));
        await store.Counter.ApplyAsync(store.CashierId, "order.create", new
        {
            orderId,
            salesDayId = store.DayId,
            folio = 1,
            publicToken = Rules.ScenarioShop.NewPublicToken(),
            customerName = "Ana",
            items = new[] { new { itemId, productId = store.ProductId, optionIds = new[] { store.OptionId }, unitPrice = 60 } },
            payments = Array.Empty<object>(),
        });

        await PutAsync(store.Owner, $"option-groups/{store.OptionGroupId}", new SaveOptionGroupRequest(
            "Extras", OptionGroupKind.Extra, [new(null, "Crema", 5)]));
        await PutAsync(store.Owner, $"products/{store.ProductId}", new SaveProductRequest(store.CategoryId, "Elotote", 90, []));

        var state = await store.Counter.StateAsync();
        var item = state["orders"]![0]!["items"]![0]!;
        Assert.Equal("Elote", (string?)item["productName"]);
        Assert.Equal(60, (decimal)item["unitPrice"]!);
        Assert.EndsWith("queso", (string?)item["options"]![0]!["name"], StringComparison.Ordinal);
        Assert.Equal("Crema", (string?)Assert.Single(state["catalog"]!["optionGroups"]!.AsArray())!["options"]!.AsArray().Single()!["name"]);
        Assert.Equal(2, await store.QueryAsync(db => db.Set<OptionItem>().CountAsync(Token)));
    }

    [Fact]
    public async Task Una_categoria_con_productos_no_se_quita_y_vacia_si()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var other = await CreateAsync(store.Owner, "categories", new SaveCategoryRequest("Bebidas", "chamoyada"));
        var off = new SaveCategoryRequest("Elotes", "elote-en-vaso", Active: false);

        await ApiHost.ExpectAsync(HttpStatusCode.Conflict, store.Owner.PutAsJsonAsync($"{Menu}/categories/{store.CategoryId}", off, ApiHost.Json, Token));
        await PutAsync(store.Owner, $"products/{store.ProductId}", new SaveProductRequest(other, "Elote", 50, []));
        await PutAsync(store.Owner, $"categories/{store.CategoryId}", off);

        Assert.Equal("Bebidas", (string?)Assert.Single((await store.Counter.StateAsync())["catalog"]!["categories"]!.AsArray())!["name"]);
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, store.Owner.PostAsJsonAsync(
            $"{Menu}/products", new SaveProductRequest(store.CategoryId, "Elote", 50, []), ApiHost.Json, Token));
    }

    [Fact]
    public async Task El_orden_es_el_que_dice_la_tienda()
    {
        using var owner = await api.SignInAsync(await api.CreateShopAsync());
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.PostAsync($"{Menu}/template", null, Token));
        var menu = await ReadAsync(owner);
        List<Guid> categories = [.. menu.Categories.Select(category => category.Id).Reverse()];
        List<Guid> chips = [.. menu.Products.Where(product => product.CategoryId == menu.Categories[0].Id).Select(product => product.Id).Reverse()];

        await PutAsync(owner, "categories/order", new SortRequest(categories));
        await PutAsync(owner, "products/order", new SortRequest(chips));

        var sorted = await ReadAsync(owner);
        Assert.Equal(categories, sorted.Categories.Select(category => category.Id));
        Assert.Equal(chips, sorted.Products.Where(product => chips.Contains(product.Id)).Select(product => product.Id));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, owner.PutAsJsonAsync($"{Menu}/products/order", new SortRequest([.. chips, Guid.NewGuid()]), ApiHost.Json, Token));

        // Lo nuevo va al final, para no mover lo que la mano ya conoce.
        var added = await CreateAsync(owner, "products", new SaveProductRequest(menu.Categories[0].Id, "Papas nuevas", 60, []));
        Assert.Equal(added, (await ReadAsync(owner)).Products.Last(product => product.CategoryId == menu.Categories[0].Id).Id);
    }

    [Fact]
    public async Task Lo_que_se_quita_se_guarda_y_se_puede_regresar()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var product = new SaveProductRequest(store.CategoryId, "Elote", 50, [store.OptionGroupId]);

        await PutAsync(store.Owner, $"products/{store.ProductId}", product with { Active = false });
        Assert.Empty((await store.Counter.StateAsync())["catalog"]!["products"]!.AsArray());
        Assert.False(Assert.Single((await ReadAsync(store.Owner)).Products).Active);

        await PutAsync(store.Owner, $"products/{store.ProductId}", product);
        var shown = Assert.Single((await store.Counter.StateAsync())["catalog"]!["products"]!.AsArray())!;
        Assert.Single(shown["optionGroupIds"]!.AsArray());
    }

    [Fact]
    public async Task Lo_mal_escrito_se_explica_y_no_guarda_nada()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var before = await store.QueryAsync(db => db.Set<Business>().Select(business => business.Revision).SingleAsync(Token));
        var product = new SaveProductRequest(store.CategoryId, "Elote", 50, []);
        (string Path, object Body, HttpStatusCode Expected)[] cases =
        [
            ("categories", new SaveCategoryRequest("X", "papas"), HttpStatusCode.BadRequest),
            ("categories", new SaveCategoryRequest("Papas", "../../etc"), HttpStatusCode.BadRequest),
            ("products", product with { Name = " " }, HttpStatusCode.BadRequest),
            ("products", product with { BasePrice = -1 }, HttpStatusCode.BadRequest),
            ("products", product with { BasePrice = 1.005m }, HttpStatusCode.BadRequest),
            ("products", product with { CategoryId = Guid.NewGuid() }, HttpStatusCode.NotFound),
            ("products", product with { OptionGroupIds = [Guid.NewGuid()] }, HttpStatusCode.NotFound),
            ("products", product with { PhotoId = Guid.NewGuid() }, HttpStatusCode.NotFound),
            ("option-groups", new SaveOptionGroupRequest("Tamaño", OptionGroupKind.Choice, [new(null, "Chico")]), HttpStatusCode.BadRequest),
            ("option-groups", new SaveOptionGroupRequest("Tamaño", OptionGroupKind.Choice, [new(Guid.NewGuid(), "Chico", 0, true)]), HttpStatusCode.NotFound),
        ];

        foreach (var (path, body, expected) in cases)
        {
            await ApiHost.ExpectAsync(expected, store.Owner.PostAsJsonAsync($"{Menu}/{path}", body, ApiHost.Json, Token));
        }

        var menu = await ReadAsync(store.Owner);
        Assert.Single(menu.Categories);
        Assert.Single(menu.Products);
        Assert.Single(menu.OptionGroups);
        Assert.Equal(before, await store.QueryAsync(db => db.Set<Business>().Select(business => business.Revision).SingleAsync(Token)));
    }

    [Fact]
    public async Task El_encargado_edita_el_menu_y_caja_no()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var manager = await ApiHost.HireWithPinAsync(store.Owner, StaffRole.Manager);
        using var tablet = await store.LinkAsync(DeviceRole.Counter, manager);
        var category = new SaveCategoryRequest("Bebidas", "chamoyada");

        await ApiHost.ExpectAsync(HttpStatusCode.OK, tablet.Http.PostAsJsonAsync($"{Menu}/categories", category, ApiHost.Json, Token));
        await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, store.Counter.Http.PostAsJsonAsync($"{Menu}/categories", category, ApiHost.Json, Token));
        await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, store.Counter.Http.GetAsync(Menu, Token));
    }

    private static Task<AdminCatalog> ReadAsync(HttpClient browser) => ApiHost.ReadAsync<AdminCatalog>(browser.GetAsync(Menu, Token));

    private static async Task<Guid> CreateAsync(HttpClient browser, string path, object body) =>
        (await ApiHost.ReadAsync<CreatedResponse>(browser.PostAsJsonAsync($"{Menu}/{path}", body, ApiHost.Json, Token))).Id;

    private static Task PutAsync(HttpClient browser, string path, object body) =>
        ApiHost.ExpectAsync(HttpStatusCode.NoContent, browser.PutAsJsonAsync($"{Menu}/{path}", body, ApiHost.Json, Token));
}
