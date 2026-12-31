using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using SkiaSharp;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Administration;

/// <summary>Una foto desde que se pide permiso para subirla hasta que cualquiera la puede ver.</summary>
public sealed class PhotoTests(PhotoHost photos) : IClassFixture<PhotoHost>
{
    private static readonly HttpClient Internet = new();

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData(SKEncodedImageFormat.Webp, "image/webp")]
    [InlineData(SKEncodedImageFormat.Jpeg, "image/jpeg")]
    public async Task Una_foto_queda_publicada_en_tres_medidas_y_sin_datos_de_la_camara(SKEncodedImageFormat format, string type)
    {
        var shop = await photos.Api.CreateShopAsync();
        using var owner = await photos.Api.SignInAsync(shop);
        const string secret = "GPS 25.8690 -97.5027";
        byte[] file = [.. Draw(1200, 900, format), .. Encoding.ASCII.GetBytes(secret)];

        var id = await UploadAsync(owner, file, type);
        var ready = await ApiHost.ReadAsync<PhotoResponse>(CompleteAsync(owner, id));

        Assert.Equal(id, ready.Id);
        var color = SKColor.Parse(ready.Color);
        Assert.InRange(color.Red, 225, 255);
        Assert.InRange(color.Blue, 0, 60);
        foreach (var size in new[] { 160, 320, 640 })
        {
            using var response = await Internet.GetAsync(Published(shop, id, size), Token);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.Equal("image/webp", response.Content.Headers.ContentType?.MediaType);
            Assert.Equal("public, max-age=31536000, immutable", string.Join(", ", response.Headers.GetValues("Cache-Control")));
            var content = await response.Content.ReadAsByteArrayAsync(Token);
            using var image = SKBitmap.Decode(content);
            Assert.Equal((size, size), (image.Width, image.Height));
            Assert.DoesNotContain(secret, Encoding.ASCII.GetString(content), StringComparison.Ordinal);
        }
    }

    [Theory]
    [InlineData(1600, 900, true)]
    [InlineData(1600, 1000, true)]
    [InlineData(1200, 900, false)]
    public async Task Una_foto_acostada_tambien_queda_a_lo_ancho_para_la_portada(int width, int height, bool wide)
    {
        var shop = await photos.Api.CreateShopAsync();
        using var owner = await photos.Api.SignInAsync(shop);
        var id = await UploadAsync(owner, Draw(width, height));
        await ApiHost.ReadAsync<PhotoResponse>(CompleteAsync(owner, id));

        foreach (var (across, tall) in new[] { (640, 360), (1280, 720) })
        {
            using var response = await Internet.GetAsync(Published(shop, id, $"wide-{across}"), Token);
            Assert.Equal(wide, response.IsSuccessStatusCode);
            if (wide)
            {
                using var image = SKBitmap.Decode(await response.Content.ReadAsByteArrayAsync(Token));
                Assert.Equal((across, tall), (image.Width, image.Height));
            }
        }
    }

    [Fact]
    public async Task Repetir_el_final_de_una_foto_regresa_lo_mismo()
    {
        using var owner = await photos.Api.SignInAsync(await photos.Api.CreateShopAsync());
        var id = await UploadAsync(owner, Draw(800, 800));

        var first = await ApiHost.ReadAsync<PhotoResponse>(CompleteAsync(owner, id));

        Assert.Equal(first, await ApiHost.ReadAsync<PhotoResponse>(CompleteAsync(owner, id)));
    }

    public static TheoryData<string, string> Impostors() => new()
    {
        { "pagina", "no es una foto" },
        { "gif", "no es una foto" },
        { "cortada", "no es una foto" },
        { "chica", "muy chica" },
        { "enorme", "demasiado grande" },
    };

    [Theory]
    [MemberData(nameof(Impostors))]
    public async Task Lo_que_no_es_una_foto_se_rechaza_y_no_se_publica(string kind, string reason)
    {
        byte[] file = kind switch
        {
            "pagina" => Encoding.UTF8.GetBytes("<html><script>alert(1)</script></html>"),
            "gif" => [.. "GIF89a"u8, .. new byte[600]],
            "cortada" => Draw(900, 900)[..300],
            "chica" => Draw(599, 1200),
            _ => Draw(3001, 700),
        };
        var shop = await photos.Api.CreateShopAsync();
        using var owner = await photos.Api.SignInAsync(shop);
        var id = await UploadAsync(owner, file);

        // La segunda vez ya no está el archivo, pero la respuesta es la misma.
        for (var attempt = 0; attempt < 2; attempt++)
        {
            using var response = await CompleteAsync(owner, id);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Contains(reason, await response.Content.ReadAsStringAsync(Token), StringComparison.Ordinal);
        }

        using var published = await Internet.GetAsync(Published(shop, id, 320), Token);
        Assert.NotEqual(HttpStatusCode.OK, published.StatusCode);
        using var assigned = await owner.PostAsJsonAsync("/api/admin/catalog/categories", new SaveCategoryRequest("Elotes", "papas"), ApiHost.Json, Token);
        var category = await assigned.Content.ReadFromJsonAsync<CreatedResponse>(Token);
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, owner.PostAsJsonAsync(
            "/api/admin/catalog/products", new SaveProductRequest(category!.Id, "Elote", 50, [], id), ApiHost.Json, Token));
    }

    [Fact]
    public async Task El_enlace_solo_acepta_ese_tipo_y_ese_tamano()
    {
        using var owner = await photos.Api.SignInAsync(await photos.Api.CreateShopAsync());
        var file = Draw(800, 800);
        var start = await StartAsync(owner, file.Length, "image/webp");

        Assert.Equal(HttpStatusCode.Forbidden, await PutAsync(start.UploadUrl, file, "text/html"));
        Assert.Equal(HttpStatusCode.Forbidden, await PutAsync(start.UploadUrl, [.. file, 0], "image/webp"));
        Assert.Equal(HttpStatusCode.Forbidden, await PutAsync(start.UploadUrl.Replace(start.Id.ToString(), Guid.NewGuid().ToString(), StringComparison.Ordinal), file, "image/webp"));
        await ApiHost.ExpectAsync(HttpStatusCode.Conflict, CompleteAsync(owner, start.Id));

        Assert.Equal(HttpStatusCode.OK, await PutAsync(start.UploadUrl, file, "image/webp"));
        using var direct = await Internet.GetAsync(new Uri(start.UploadUrl.Split('?')[0]), Token);
        Assert.Equal(HttpStatusCode.Forbidden, direct.StatusCode);
    }

    [Theory]
    [InlineData("image/png", 5000)]
    [InlineData("text/html", 5000)]
    [InlineData("image/webp", 0)]
    [InlineData("image/webp", PhotoService.MaxSize + 1)]
    public async Task No_se_da_permiso_para_subir_otra_cosa(string type, long size)
    {
        using var owner = await photos.Api.SignInAsync(await photos.Api.CreateShopAsync());

        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, owner.PostAsJsonAsync("/api/admin/photos", new StartPhotoRequest(type, size), ApiHost.Json, Token));
    }

    [Theory]
    [InlineData(ApiHost.AppOrigin, true)]
    [InlineData("https://otra-pagina.test", false)]
    public async Task El_navegador_solo_deja_subir_desde_nuestra_app(string origin, bool allowed)
    {
        using var request = new HttpRequestMessage(HttpMethod.Options, $"{photos.Settings.Endpoint}/{photos.Settings.UploadsBucket}/b/x/y");
        request.Headers.Add("Origin", origin);
        request.Headers.Add("Access-Control-Request-Method", "PUT");
        request.Headers.Add("Access-Control-Request-Headers", "content-type");

        using var response = await Internet.SendAsync(request, Token);

        Assert.Equal(allowed, response.Headers.TryGetValues("Access-Control-Allow-Origin", out var origins) && origins.Contains(origin));
    }

    [Fact]
    public async Task La_foto_de_un_producto_llega_a_las_tabletas()
    {
        using var store = await TestStore.CreateAsync(photos.Api);
        var before = (await store.Counter.PingAsync()).Revision;
        var id = await UploadAsync(store.Owner, Draw(800, 800));
        var ready = await ApiHost.ReadAsync<PhotoResponse>(CompleteAsync(store.Owner, id));

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.PutAsJsonAsync(
            $"/api/admin/catalog/products/{store.ProductId}/photo", new ProductPhotoRequest(id), ApiHost.Json, Token));

        var changes = await store.Counter.StateAsync($"changes?since={before}");
        var product = Assert.Single(changes["catalog"]!["products"]!.AsArray())!;
        Assert.Equal(id.ToString(), (string?)product["photoId"]);
        Assert.Equal(ready.Color, (string?)product["photoColor"]);
        Assert.Equal($"{photos.Settings.PublicBaseUrl}/b/{store.Shop.BusinessId}", (string?)changes["business"]!["photosUrl"]);
    }

    [Fact]
    public async Task El_logo_llega_a_la_tele_y_se_puede_quitar()
    {
        var shop = await photos.Api.CreateShopAsync();
        using var owner = await photos.Api.SignInAsync(shop);
        using var tv = await photos.Api.PairTvAsync(owner);
        var logo = await UploadAsync(owner, Draw(600, 600));
        var settings = new BusinessSettings("Elotes", true, false, false, true, LogoId: logo);

        // Mientras no esté publicada no sirve de logo.
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, owner.PutAsJsonAsync("/api/admin/settings", settings, Token));
        await ApiHost.ExpectAsync(HttpStatusCode.OK, CompleteAsync(owner, logo));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.PutAsJsonAsync("/api/admin/settings", settings, Token));

        var view = await ApiHost.ReadAsync<SettingsView>(owner.GetAsync("/api/admin/settings", Token));
        Assert.Equal(settings, view.Settings);
        var url = (await ReadTvAsync(tv)).LogoUrl;
        Assert.Equal($"{view.PhotosUrl}/{logo}-320.webp", url);
        Assert.Equal(HttpStatusCode.OK, (await Internet.GetAsync(url, Token)).StatusCode);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.PutAsJsonAsync("/api/admin/settings", settings with { LogoId = null }, Token));
        Assert.Null((await ReadTvAsync(tv)).LogoUrl);
    }

    [Fact]
    public async Task Caja_no_puede_subir_fotos()
    {
        using var store = await TestStore.CreateAsync(photos.Api, open: false);

        await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, store.Counter.Http.PostAsJsonAsync(
            "/api/admin/photos", new StartPhotoRequest("image/webp", 5000), ApiHost.Json, Token));

        var manager = await ApiHost.HireWithPinAsync(store.Owner, StaffRole.Manager);
        using var tablet = await store.LinkAsync(DeviceRole.Counter, manager);
        await ApiHost.ExpectAsync(HttpStatusCode.OK, tablet.Http.PostAsJsonAsync(
            "/api/admin/photos", new StartPhotoRequest("image/webp", 5000), ApiHost.Json, Token));
    }

    private static async Task<TvBusiness> ReadTvAsync(HttpClient tv) =>
        (await ApiHost.ReadAsync<TvState>(tv.GetAsync("/api/device/snapshot", Token))).Business;

    private static async Task<Guid> UploadAsync(HttpClient browser, byte[] file, string type = "image/webp")
    {
        var start = await StartAsync(browser, file.Length, type);
        Assert.Equal(HttpStatusCode.OK, await PutAsync(start.UploadUrl, file, type));
        return start.Id;
    }

    private static Task<StartPhotoResponse> StartAsync(HttpClient browser, long size, string type) =>
        ApiHost.ReadAsync<StartPhotoResponse>(browser.PostAsJsonAsync("/api/admin/photos", new StartPhotoRequest(type, size), ApiHost.Json, Token));

    private static Task<HttpResponseMessage> CompleteAsync(HttpClient browser, Guid id) =>
        browser.PostAsync($"/api/admin/photos/{id}/complete", null, Token);

    private static async Task<HttpStatusCode> PutAsync(string url, byte[] file, string type)
    {
        using var content = new ByteArrayContent(file);
        content.Headers.ContentType = new MediaTypeHeaderValue(type);
        using var response = await Internet.PutAsync(new Uri(url), content, Token);
        return response.StatusCode;
    }

    private Uri Published(TestShop shop, Guid id, object size) =>
        new($"{photos.Settings.PublicBaseUrl}/b/{shop.BusinessId}/{id}-{size}.webp");

    /// <summary>Un elote muy sencillo: fondo amarillo con una franja verde.</summary>
    private static byte[] Draw(int width, int height, SKEncodedImageFormat format = SKEncodedImageFormat.Webp)
    {
        using var bitmap = new SKBitmap(width, height);
        using (var canvas = new SKCanvas(bitmap))
        using (var green = new SKPaint { Color = new SKColor(78, 154, 53) })
        {
            canvas.Clear(new SKColor(255, 200, 30));
            canvas.DrawRect(0, 0, width, height / 4f, green);
        }

        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(format, 90);
        return data.ToArray();
    }
}
