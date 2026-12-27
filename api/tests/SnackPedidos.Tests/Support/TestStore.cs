using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing.Handlers;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Tests.Rules;

namespace SnackPedidos.Tests.Support;

/// <summary>Tableta vinculada, con las cookies a la mano para poder abrir también su conexión en vivo.</summary>
public sealed class TestTablet(ApiHost api, HttpClient http, CookieContainer cookies) : IDisposable
{
    public HttpClient Http => http;

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    public static CommandEnvelope Command(Guid staffId, string type, object payload, DateTimeOffset? at = null) => new(
        Guid.CreateVersion7(), type, staffId, at ?? DateTimeOffset.UtcNow, JsonSerializer.SerializeToElement(payload, ApiHost.Json));

    public Task<HttpResponseMessage> PostAsync(params CommandEnvelope[] commands) =>
        http.PostAsJsonAsync("/api/device/commands", new CommandBatch(commands), ApiHost.Json, Token);

    public async Task<CommandBatchResult> SendAsync(params CommandEnvelope[] commands) =>
        await ApiHost.ReadAsync<CommandBatchResult>(PostAsync(commands));

    /// <returns>El código del rechazo, o nulo si se aplicó.</returns>
    public async Task<string?> TryAsync(Guid staffId, string type, object payload, DateTimeOffset? at = null)
    {
        var result = Assert.Single((await SendAsync(Command(staffId, type, payload, at))).Results);
        Assert.NotEqual(CommandStatus.Duplicate, result.Status);
        return result.Code;
    }

    public async Task ApplyAsync(Guid staffId, string type, object payload, DateTimeOffset? at = null) =>
        Assert.Null(await TryAsync(staffId, type, payload, at));

    public async Task<JsonObject> StateAsync(string path = "snapshot") =>
        (await ApiHost.ReadAsync<JsonObject>(http.GetAsync($"/api/device/{path}", Token)))!;

    public Task<PingResponse> PingAsync() => ApiHost.ReadAsync<PingResponse>(http.GetAsync("/api/device/ping", Token));

    /// <summary>Conexión en vivo por WebSocket, como la abre la app.</summary>
    public HubConnection Connect(string origin = ApiHost.AppOrigin)
    {
        var address = new Uri(ApiHost.Address, DeviceHub.Path);
        return new HubConnectionBuilder()
            .WithUrl(address, options =>
            {
                options.Transports = HttpTransportType.WebSockets;
                options.Headers["Origin"] = origin;
                options.HttpMessageHandlerFactory = _ => new CookieContainerHandler(cookies) { InnerHandler = api.Server.CreateHandler() };
                options.WebSocketFactory = async (context, cancellationToken) =>
                {
                    var client = api.Server.CreateWebSocketClient();
                    client.ConfigureRequest = request =>
                    {
                        request.Headers.Cookie = cookies.GetCookieHeader(ApiHost.Address);
                        request.Headers.Origin = origin;
                    };
                    return await client.ConnectAsync(context.Uri, cancellationToken);
                };
            })
            .Build();
    }

    public void Dispose() => http.Dispose();
}

/// <summary>Negocio listo para vender: menú, mostrador, dueña y una cajera que ya puso su PIN y puede abrir caja.</summary>
public sealed class TestStore : IDisposable
{
    private readonly ApiHost _api;

    private TestStore(ApiHost api, TestShop shop, HttpClient owner, TestTablet counter)
    {
        _api = api;
        Shop = shop;
        Owner = owner;
        Counter = counter;
    }

    public TestShop Shop { get; }
    public HttpClient Owner { get; }
    public TestTablet Counter { get; }
    public Guid OwnerId { get; private set; }
    public Guid CashierId { get; private set; }
    public Guid CategoryId { get; } = Guid.CreateVersion7();
    public Guid ProductId { get; } = Guid.CreateVersion7();
    public Guid OptionGroupId { get; } = Guid.CreateVersion7();
    public Guid OptionId { get; } = Guid.CreateVersion7();
    public Guid DayId { get; } = Guid.CreateVersion7();

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    public static async Task<TestStore> CreateAsync(ApiHost api, bool open = true, string name = "Elotes de prueba")
    {
        var shop = await api.CreateShopAsync(name);
        var owner = await api.SignInAsync(shop);
        var cashier = await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier, runsSalesDay: true);
        var store = new TestStore(api, shop, owner, await LinkAsync(api, shop, DeviceRole.Counter))
        {
            CashierId = cashier,
            OwnerId = (await ApiHost.MeAsync(owner)).Person!.Id,
        };
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(store.Counter.Http, cashier));
        await store.EditAsync(db =>
        {
            var category = new Category { Id = store.CategoryId, Name = name, ArtKey = "elote-en-vaso" };
            var extras = new OptionGroup { Id = store.OptionGroupId, Name = name, Kind = OptionGroupKind.Extra, MaxSelect = 3 };
            db.Add(category);
            db.Add(new Product { Id = store.ProductId, CategoryId = category.Id, Name = $"{name} grande", BasePrice = 50 });
            db.Add(extras);
            db.Add(new OptionItem { Id = store.OptionId, OptionGroupId = extras.Id, Name = $"{name} queso", PriceDelta = 10 });
            return Task.CompletedTask;
        });
        if (open)
        {
            await store.Counter.ApplyAsync(cashier, "day.open", new { salesDayId = store.DayId, openingCash = 500 });
        }

        return store;
    }

    public Task<TestTablet> LinkAsync(DeviceRole role) => LinkAsync(_api, Shop, role);

    /// <summary>Otra tableta con alguien ya adentro.</summary>
    public async Task<TestTablet> LinkAsync(DeviceRole role, Guid staffId)
    {
        var tablet = await LinkAsync(role);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(tablet.Http, staffId));
        return tablet;
    }

    public async Task EditAsync(Func<AppDbContext, Task> change)
    {
        await using var db = _api.Services.GetRequiredService<BusinessDatabase>().Open(Shop.BusinessId);
        await db.InTransactionAsync(
            async token =>
            {
                await change(db);
                return await db.SaveChangesAsync(token);
            },
            Token);
    }

    public async Task<T> QueryAsync<T>(Func<AppDbContext, Task<T>> query)
    {
        await using var db = _api.Services.GetRequiredService<BusinessDatabase>().Open(Shop.BusinessId);
        return await db.InTransactionAsync(_ => query(db), Token);
    }

    public object NewOrder(Guid orderId, int folio = 1, Guid? itemId = null, decimal? paid = null) => new
    {
        orderId,
        salesDayId = DayId,
        folio,
        publicToken = ScenarioShop.NewPublicToken(),
        customerName = "Ana",
        items = new[] { new { itemId = itemId ?? Guid.CreateVersion7(), productId = ProductId, optionIds = Array.Empty<Guid>(), unitPrice = 50 } },
        payments = paid is { } amount ? new[] { new { paymentId = Guid.CreateVersion7(), method = "cash", amount } } : [],
    };

    /// <summary>Pedido de $50 con un solo producto.</summary>
    public async Task<(Guid OrderId, Guid ItemId)> SellAsync(int folio = 1, decimal? paid = null)
    {
        var (orderId, itemId) = (Guid.CreateVersion7(), Guid.CreateVersion7());
        await Counter.ApplyAsync(CashierId, "order.create", NewOrder(orderId, folio, itemId, paid));
        return (orderId, itemId);
    }

    /// <summary>Cocina termina el único producto del pedido: queda listo.</summary>
    public Task FinishAsync(Guid orderId, Guid itemId, bool done = true) =>
        Counter.ApplyAsync(CashierId, "item.setDone", new { orderId, itemId, done }, _api.Clock.GetUtcNow());

    /// <summary>Lo que trae el QR de un pedido.</summary>
    public Task<string> TokenOfAsync(Guid orderId) =>
        QueryAsync(db => db.Set<CustomerOrder>().Where(order => order.Id == orderId).Select(order => order.PublicToken).SingleAsync(Token));

    public void Dispose()
    {
        Owner.Dispose();
        Counter.Dispose();
    }

    private static async Task<TestTablet> LinkAsync(ApiHost api, TestShop shop, DeviceRole role)
    {
        var cookies = new CookieContainer();
        return new TestTablet(api, await api.LinkTabletAsync(shop, role, cookies), cookies);
    }
}
