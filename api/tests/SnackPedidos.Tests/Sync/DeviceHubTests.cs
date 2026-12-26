using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.SignalR.Client;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Sync;

/// <summary>El aviso en vivo llega a las pantallas del negocio y a nadie más.</summary>
public sealed class DeviceHubTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(10);

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Un_pedido_avisa_a_las_pantallas_de_su_negocio_y_a_ninguna_otra()
    {
        using var store = await TestStore.CreateAsync(api);
        using var other = await TestStore.CreateAsync(api);
        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen);
        await using var mine = await ListenAsync(kitchen);
        await using var theirs = await ListenAsync(other.Counter);

        var (orderId, _) = await store.SellAsync();
        var received = await mine.NextAsync();
        Assert.Equal([orderId], received.OrderIds);
        Assert.Equal((await store.Counter.PingAsync()).Revision, received.Revision);

        // El primer aviso que recibe el otro negocio es el suyo: el anterior nunca le llegó.
        var (otherOrder, _) = await other.SellAsync();
        Assert.Equal([otherOrder], (await theirs.NextAsync()).OrderIds);
        Assert.Empty(mine.Pending);
    }

    [Fact]
    public async Task Un_rechazo_o_un_repetido_no_avisa()
    {
        using var store = await TestStore.CreateAsync(api);
        await using var screen = await ListenAsync(store.Counter);
        var command = TestTablet.Command(store.CashierId, "order.create", store.NewOrder(Guid.CreateVersion7()));
        await store.Counter.SendAsync(command);
        await store.Counter.SendAsync(command);
        Assert.Equal("order_not_found", await store.Counter.TryAsync(store.CashierId, "order.deliver", new { orderId = Guid.CreateVersion7() }));
        await store.SellAsync(2);

        var first = await screen.NextAsync();
        Assert.Equal(first.Revision + 1, (await screen.NextAsync()).Revision);
        Assert.Empty(screen.Pending);
    }

    [Fact]
    public async Task Quitarle_el_acceso_a_alguien_avisa_a_las_pantallas()
    {
        using var store = await TestStore.CreateAsync(api);
        await using var screen = await ListenAsync(store.Counter);
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent,
            store.Owner.PutAsJsonAsync($"/api/admin/staff/{store.CashierId}", new UpdateStaffRequest("Caro", StaffRole.Cashier, false), ApiHost.Json, Token));

        var change = await screen.NextAsync();
        var state = await store.Counter.StateAsync($"changes?since={change.Revision - 1}");
        Assert.Equal(store.OwnerId.ToString(), Assert.Single(state["people"]!.AsArray())!["id"]!.GetValue<string>());
    }

    [Fact]
    public async Task Desvincular_una_pantalla_corta_su_conexion()
    {
        using var store = await TestStore.CreateAsync(api);
        using var kitchen = await store.LinkAsync(DeviceRole.Kitchen);
        await using var screen = await ListenAsync(kitchen);
        var device = (await ApiHost.ReadAsync<List<DeviceListItem>>(store.Owner.GetAsync("/api/admin/devices", Token)))
            .Single(item => item.Role == DeviceRole.Kitchen);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.DeleteAsync($"/api/admin/devices/{device.Id}", Token));
        await screen.Closed.WaitAsync(Patience, Token);
        await Assert.ThrowsAnyAsync<Exception>(() => kitchen.Connect().StartAsync(Token));
    }

    [Fact]
    public async Task Otra_pagina_no_puede_abrir_la_conexion()
    {
        using var store = await TestStore.CreateAsync(api);
        await using var connection = store.Counter.Connect("https://otra-pagina.ejemplo.test");
        var problem = await Assert.ThrowsAsync<HttpRequestException>(() => connection.StartAsync(Token));
        Assert.Equal(HttpStatusCode.Forbidden, problem.StatusCode);
    }

    private static async Task<Screen> ListenAsync(TestTablet tablet)
    {
        var screen = new Screen(tablet.Connect());
        await screen.StartAsync();
        return screen;
    }

    private sealed class Screen : IAsyncDisposable
    {
        private readonly HubConnection _connection;
        private readonly SemaphoreSlim _arrived = new(0);
        private readonly TaskCompletionSource _closed = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Screen(HubConnection connection)
        {
            _connection = connection;
            _connection.Closed += _ =>
            {
                _closed.TrySetResult();
                return Task.CompletedTask;
            };
            _connection.On<ChangedMessage>(DeviceHub.ChangedEvent, message =>
            {
                Pending.Enqueue(message);
                _arrived.Release();
            });
        }

        public ConcurrentQueue<ChangedMessage> Pending { get; } = new();

        public Task Closed => _closed.Task;

        public Task StartAsync() => _connection.StartAsync(Token);

        public async Task<ChangedMessage> NextAsync()
        {
            Assert.True(await _arrived.WaitAsync(Patience, Token), "No llegó ningún aviso.");
            Assert.True(Pending.TryDequeue(out var message));
            return message;
        }

        public async ValueTask DisposeAsync()
        {
            await _connection.DisposeAsync();
            _arrived.Dispose();
        }
    }
}
