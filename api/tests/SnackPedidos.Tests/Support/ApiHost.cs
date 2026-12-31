using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Mvc.Testing.Handlers;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Customers;
using SnackPedidos.Api.Devices;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Photos;
using SnackPedidos.Infrastructure.Places;
using SnackPedidos.Infrastructure.Platform;
using SnackPedidos.Infrastructure.Push;

namespace SnackPedidos.Tests.Support;

public sealed record TestShop(Guid BusinessId, string Slug, string Owner, string Password);

/// <summary>La API completa contra PostgreSQL real. Cada prueba abre sus propios negocios.</summary>
public sealed class ApiHost : IAsyncDisposable
{
    public const string AppOrigin = "https://negocio.ejemplo.test";
    public const string CustomerOrigin = "https://pedido.ejemplo.test";
    public const string Pin = "4826";
    public static readonly Uri Address = new("https://api.ejemplo.test");
    private const string IpHeader = "X-Prueba-Ip";

    // Cada prueba entra muchas veces. La cuenta real se comprueba aparte, en CredentialTests.
    private const int FewIterations = 1_000;
    private static int _lastNumber;

    public const string PhotosUrl = "https://img.ejemplo.test";

    /// <summary>Firma enlaces sin que haya nada del otro lado. Las pruebas de fotos usan un almacén de verdad.</summary>
    private static readonly PhotoStorageSettings NoStorage = new(
        "http://127.0.0.1:1", "prueba", "prueba", "subidas", "fotos", PhotosUrl);

    private readonly WebApplicationFactory<Program> _factory;
    private readonly ServiceProvider _platform;

    public ApiHost(DatabaseFixture database)
        : this(database, NoStorage)
    {
    }

    internal ApiHost(DatabaseFixture database, PhotoStorageSettings photos)
    {
        var keys = NewKeys();
        var hasher = new SecretHasher(keys, FewIterations);
        _factory = Create(database.AppConnection, keys, photos).WithWebHostBuilder(host => host
            .UseSetting(TabletPushSettings.Name, TabletInbox.Account)
            .ConfigureTestServices(services => services
                .Replace(ServiceDescriptor.Singleton<TimeProvider>(Clock))
                .Replace(ServiceDescriptor.Singleton(new PushTransport(Push)))
                .Replace(ServiceDescriptor.Singleton(new TabletPushTransport(Tablets)))
                .Replace(ServiceDescriptor.Singleton(new PlaceSearchTransport(Places, new Uri("https://lugares.prueba.test"))))
                .Replace(ServiceDescriptor.Singleton(hasher))));

        // Igual que los comandos de administración: conexión de migraciones y las mismas llaves.
        _platform = new ServiceCollection()
            .AddSingleton<TimeProvider>(Clock)
            .AddPersistence(database.AdminConnection)
            .AddAccess(keys)
            .Replace(ServiceDescriptor.Singleton(hasher))
            .AddSingleton(Terms)
            .AddSingleton<BusinessService>()
            .BuildServiceProvider();
    }

    public static JsonSerializerOptions Json { get; } = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower), new ClockTimeConverter() },
    };

    /// <summary>Lo que la API usa si nadie escribe otra cosa.</summary>
    public static PlanTerms Terms { get; } = new(MonthlyPrice: 299, TrialDays: 15, GraceDays: 5);

    public TestClock Clock { get; } = new();

    /// <summary>Quien reparte los avisos: los recibe, los revisa como un navegador y no los manda a internet.</summary>
    public PushInbox Push { get; } = new();

    /// <summary>Hace de Firebase: entrega lo que se le manda a la app instalada en una tableta.</summary>
    public TabletInbox Tablets { get; } = new();

    /// <summary>El buscador de direcciones de las pruebas: nunca se sale a internet.</summary>
    public PlaceBook Places { get; } = new();

    public IServiceProvider Services => _factory.Services;

    public TestServer Server => _factory.Server;

    public BusinessService Platform => _platform.GetRequiredService<BusinessService>();

    public T PlatformService<T>()
        where T : notnull => _platform.GetRequiredService<T>();

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    public static WebApplicationFactory<Program> Create(
        string connection, AccessKeys? keys = null, PhotoStorageSettings? photos = null)
    {
        var used = keys ?? NewKeys();
        var storage = photos ?? NoStorage;
        return new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment("Testing");
            host.UseSetting("ConnectionStrings:App", connection);
            host.UseSetting("App:AllowedOrigins", AppOrigin);
            host.UseSetting("App:ClientIpHeader", IpHeader);
            host.UseSetting("App:CustomerBaseUrl", CustomerOrigin);
            host.UseSetting("Push:ContactUrl", "https://contacto.prueba.test");
            host.UseSetting(AccessKeys.SigningName, Convert.ToBase64String(used.Signing));
            host.UseSetting(AccessKeys.PepperName, Convert.ToBase64String(used.Pepper));
            host.UseSetting(AccessKeys.EncryptionName, Convert.ToBase64String(used.Encryption));
            host.UseSetting(PhotoStorageSettings.EndpointName, storage.Endpoint);
            host.UseSetting(PhotoStorageSettings.AccessKeyIdName, storage.AccessKeyId);
            host.UseSetting(PhotoStorageSettings.SecretAccessKeyName, storage.SecretAccessKey);
            host.UseSetting(PhotoStorageSettings.UploadsBucketName, storage.UploadsBucket);
            host.UseSetting(PhotoStorageSettings.PhotosBucketName, storage.PhotosBucket);
            host.UseSetting(PhotoStorageSettings.PublicBaseUrlName, storage.PublicBaseUrl);
            host.ConfigureTestServices(DoNotResumeOnStart);
        });
    }

    /// <summary>
    /// Todas las pruebas comparten la base y cada una arranca su servidor. Al arrancar, uno de verdad retoma lo pendiente de
    /// todos los negocios: aquí le cancelaría el pedido a otra prueba. ResumeTests lo comprueba aparte.
    /// </summary>
    private static void DoNotResumeOnStart(IServiceCollection services)
    {
        Type[] resumers = [typeof(NoticeSender), typeof(PickupWatch)];
        var found = services
            .Where(service => service.ServiceType == typeof(IHostedService)
                && service.ImplementationFactory is { } create && resumers.Contains(create.GetType().GenericTypeArguments[1]))
            .ToList();
        Assert.Equal(resumers.Length, found.Count);
        found.ForEach(service => services.Remove(service));
    }

    public static string Unique(string prefix) => $"{prefix}-{Interlocked.Increment(ref _lastNumber).ToString(CultureInfo.InvariantCulture)}";

    /// <summary>Un navegador nuevo, con sus propias cookies y su propia dirección.</summary>
    /// <param name="cookies">Para compartirlas con una conexión en vivo.</param>
    /// <param name="origin">La página que está abierta en él.</param>
    public HttpClient OpenBrowser(CookieContainer? cookies = null, string origin = AppOrigin)
    {
        var client = _factory.CreateDefaultClient(Address, new CookieContainerHandler(cookies ?? new CookieContainer()));
        client.DefaultRequestHeaders.Add(IpHeader, Unique("ip"));
        client.DefaultRequestHeaders.Add("Origin", origin);
        return client;
    }

    /// <summary>La app instalada en una tableta: sin cookies, con sus credenciales en encabezados.</summary>
    public HttpClient OpenInstalledApp()
    {
        var client = _factory.CreateDefaultClient(Address, new InstalledAppHandler());
        client.DefaultRequestHeaders.Add(IpHeader, Unique("ip"));
        client.DefaultRequestHeaders.Add("Origin", InstalledApp.Origin);
        return client;
    }

    /// <summary>Negocio nuevo cuyo dueño ya cambió la contraseña temporal.</summary>
    public async Task<TestShop> CreateShopAsync(string name = "Elotes de prueba")
    {
        var slug = Unique("tienda");
        var owner = Unique("duena");
        var created = await Platform.CreateAsync(new NewBusiness(name, slug, "America/Matamoros", owner, "Ana"), Token);
        var shop = new TestShop(created.BusinessId, slug, owner, Unique("Mazorca-dulce"));
        await ReplaceTemporaryPasswordAsync(owner, created.TemporaryPassword!, shop.Password);
        return shop;
    }

    public async Task ReplaceTemporaryPasswordAsync(string username, string temporary, string password)
    {
        using var browser = await SignInAsync(username, temporary);
        await ExpectAsync(HttpStatusCode.NoContent, browser.PostAsJsonAsync("/api/auth/change-password", new ChangePasswordRequest(temporary, password), Token));
    }

    public Task<HttpClient> SignInAsync(TestShop shop) => SignInAsync(shop.Owner, shop.Password);

    public async Task<HttpClient> SignInAsync(string username, string password, HttpClient? browser = null)
    {
        browser ??= OpenBrowser();
        await ExpectAsync(HttpStatusCode.OK, browser.PostAsJsonAsync("/api/auth/login", new LoginRequest(username, password), Token));
        return browser;
    }

    /// <summary>Tableta vinculada al negocio, todavía sin nadie adentro.</summary>
    public async Task<HttpClient> LinkTabletAsync(TestShop shop, DeviceRole role = DeviceRole.Counter, CookieContainer? cookies = null)
    {
        var tablet = await SignInAsync(shop.Owner, shop.Password, OpenBrowser(cookies));
        await ExpectAsync(HttpStatusCode.NoContent, tablet.PostAsJsonAsync("/api/device/link", new LinkDeviceRequest(role), Json, Token));
        return tablet;
    }

    /// <summary>Persona con usuario propio y contraseña definitiva.</summary>
    public async Task<(Guid Id, string Username, string Password)> HireAsync(HttpClient owner, StaffRole role, string? pin = null, string name = "Beto")
    {
        var username = Unique("persona");
        var created = await ReadAsync<StaffCreated>(
            owner.PostAsJsonAsync("/api/admin/staff", new CreateStaffRequest(name, role, username, pin), Json, Token));
        var password = Unique("Papas-con-queso");
        await ReplaceTemporaryPasswordAsync(username, created.TemporaryPassword!, password);
        return (created.Id, username, password);
    }

    /// <summary>Una tele con su código ya aprobado por el dueño.</summary>
    public async Task<HttpClient> PairTvAsync(HttpClient owner)
    {
        var tv = OpenBrowser();
        var pairing = await ReadAsync<PairingStarted>(tv.PostAsync("/api/device/pairing", null, Token));
        await ExpectAsync(
            HttpStatusCode.NoContent, owner.PostAsJsonAsync("/api/admin/devices/approve", new ApprovePairingRequest(pairing.Code), Token));
        Assert.True((await ReadAsync<PairingClaimed>(
            tv.PostAsJsonAsync($"/api/device/pairing/{pairing.Id}/claim", new PairingClaimRequest(pairing.Secret), Token))).Linked);
        return tv;
    }

    public static async Task<Guid> HireWithPinAsync(
        HttpClient owner, StaffRole role, string pin = Pin, string name = "Caro", bool runsSalesDay = false) =>
        (await ReadAsync<StaffCreated>(
            owner.PostAsJsonAsync("/api/admin/staff", new CreateStaffRequest(name, role, null, pin, runsSalesDay), Json, Token))).Id;

    public static Task<HttpResponseMessage> EnterPinAsync(HttpClient tablet, Guid staffId, string pin = Pin) =>
        tablet.PostAsJsonAsync("/api/auth/pin", new PinSignInRequest(staffId, pin), Token);

    public static Task<MeResponse> MeAsync(HttpClient browser) => ReadAsync<MeResponse>(browser.GetAsync("/api/auth/me", Token));

    public static async Task<T> ReadAsync<T>(Task<HttpResponseMessage> request)
    {
        using var response = await request;
        var text = await response.Content.ReadAsStringAsync(Token);
        Assert.True(response.IsSuccessStatusCode, $"{(int)response.StatusCode}: {text}");
        return JsonSerializer.Deserialize<T>(text, Json)!;
    }

    /// <summary>Revisa el resultado y, si es un error, regresa su código.</summary>
    public static async Task<string?> ExpectAsync(HttpStatusCode expected, Task<HttpResponseMessage> request)
    {
        using var response = await request;
        var text = await response.Content.ReadAsStringAsync(Token);
        Assert.True(expected == response.StatusCode, $"Se esperaba {(int)expected} y llegó {(int)response.StatusCode}: {text}");
        return response.IsSuccessStatusCode || text.Length == 0
            ? null
            : JsonDocument.Parse(text).RootElement.TryGetProperty("code", out var code) ? code.GetString() : null;
    }

    public async ValueTask DisposeAsync()
    {
        await _platform.DisposeAsync();
        await _factory.DisposeAsync();
    }

    private static AccessKeys NewKeys() =>
        new(RandomNumberGenerator.GetBytes(32), RandomNumberGenerator.GetBytes(32), RandomNumberGenerator.GetBytes(32));
}
