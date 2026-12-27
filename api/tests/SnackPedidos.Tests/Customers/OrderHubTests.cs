using System.Threading.Channels;
using Microsoft.AspNetCore.SignalR.Client;
using SnackPedidos.Api.Customers;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Customers;

/// <summary>La página abierta cambia sola, y solo por lo suyo.</summary>
public sealed class OrderHubTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(10);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Avisa_a_quien_le_cambio_el_pedido_y_a_los_demas_solo_su_lugar()
    {
        using var store = await TestStore.CreateAsync(api);
        using var other = await TestStore.CreateAsync(api);
        var (first, firstItem) = await store.SellAsync(1);
        var (second, _) = await store.SellAsync(2);
        var (foreign, foreignItem) = await other.SellAsync(1);
        await using var firstPage = await ListenAsync(store, first);
        await using var secondPage = await ListenAsync(store, second);
        await using var foreignPage = await ListenAsync(other, foreign);

        await store.FinishAsync(first, firstItem);
        Assert.Equal(new OrderChangedMessage(Reload: true), await firstPage.NextAsync());
        Assert.Equal(new OrderChangedMessage(Reload: false, 0), await secondPage.NextAsync());

        // Lo primero que recibe la otra tienda es lo suyo.
        await other.FinishAsync(foreign, foreignItem);
        Assert.Equal(new OrderChangedMessage(Reload: true), await foreignPage.NextAsync());
        Assert.False(foreignPage.HasMore);
    }

    [Fact]
    public async Task Pedir_algo_mas_o_agotar_un_producto_tambien_avisa()
    {
        using var store = await TestStore.CreateAsync(api);
        var (orderId, _) = await store.SellAsync();
        await using var page = await ListenAsync(store, orderId);
        using var phone = new TestPhone(api, store.Shop.Slug);
        Assert.Null(await phone.AskForMoreAsync(await store.TokenOfAsync(orderId), store.ProductId));
        Assert.True((await page.NextAsync()).Reload);

        await store.Counter.ApplyAsync(store.CashierId, "product.setAvailable", new { productId = store.ProductId, available = false });
        Assert.True((await page.NextAsync()).Reload);
    }

    [Fact]
    public async Task Con_el_enlace_de_otra_tienda_se_corta()
    {
        using var store = await TestStore.CreateAsync(api);
        using var other = await TestStore.CreateAsync(api);
        var token = await store.TokenOfAsync((await store.SellAsync()).OrderId);
        using var phone = new TestPhone(api, store.Shop.Slug);
        await using var connection = phone.Connect(token, other.Shop.Slug);
        var closed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        connection.Closed += _ =>
        {
            closed.TrySetResult();
            return Task.CompletedTask;
        };
        await connection.StartAsync(Token);
        await closed.Task.WaitAsync(Patience, Token);
    }

    private async Task<Page> ListenAsync(TestStore store, Guid orderId)
    {
        using var phone = new TestPhone(api, store.Shop.Slug);
        var page = new Page(phone.Connect(await store.TokenOfAsync(orderId)));
        await page.StartAsync();

        // El grupo se asigna después del saludo: hay que esperar a que la conexión quede apuntada.
        var connections = (OrderPageConnections)api.Services.GetService(typeof(OrderPageConnections))!;
        while (!connections.OrdersOf(store.Shop.BusinessId).Contains(orderId))
        {
            await Task.Delay(10, Token);
        }

        await Task.Delay(50, Token);
        return page;
    }

    private sealed class Page : IAsyncDisposable
    {
        private readonly HubConnection _connection;
        private readonly Channel<OrderChangedMessage> _messages = Channel.CreateUnbounded<OrderChangedMessage>();

        public Page(HubConnection connection)
        {
            _connection = connection;
            _connection.On<OrderChangedMessage>(OrderHub.ChangedEvent, message => _messages.Writer.TryWrite(message));
        }

        public bool HasMore => _messages.Reader.TryPeek(out _);

        public Task StartAsync() => _connection.StartAsync(Token);

        public async Task<OrderChangedMessage> NextAsync() => await _messages.Reader.ReadAsync(Token).AsTask().WaitAsync(Patience, Token);

        public ValueTask DisposeAsync() => _connection.DisposeAsync();
    }
}
