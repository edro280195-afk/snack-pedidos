using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SnackPedidos.Api.Customers;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Customers;

/// <summary>
/// Lo que un servidor retoma al arrancar. Busca en todos los negocios, así que corre sola: a la vez que las demás les
/// cancelaría sus pedidos.
/// </summary>
[Collection(nameof(Alone))]
public sealed class ResumeTests(DatabaseFixture database, ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Los_avisos_pendientes_se_retoman_al_arrancar()
    {
        using var store = await TestStore.CreateAsync(api);
        var (orderId, itemId) = await store.SellAsync();
        using var phone = new TestPhone(api, store.Shop.Slug);
        await phone.SubscribeAsync(await store.TokenOfAsync(orderId));
        await store.FinishAsync(orderId, itemId);
        api.Clock.Advance(TimeSpan.FromSeconds(11));

        // Lo mismo que hace un servidor que acaba de arrancar.
        await api.Services.GetRequiredService<NoticeSender>().StartAsync(Token);
        for (var tries = 0; tries < 100 && phone.Push.Received.IsEmpty; tries++)
        {
            await Task.Delay(50, Token);
        }

        Assert.Single(phone.Push.Received);
    }

    [Fact]
    public async Task Los_pedidos_por_contestar_se_retoman_al_arrancar()
    {
        using var store = await TestStore.CreateAsync(api);
        await AddPickupAsync(store, api.Clock.GetUtcNow().AddSeconds(1));

        await api.Services.GetRequiredService<PickupWatch>().StartAsync(Token);
        for (var tries = 0; tries < 100 && await StatusAsync(store) == PickupStatus.Pending; tries++)
        {
            await Task.Delay(100, Token);
        }

        Assert.Equal(PickupStatus.Expired, await StatusAsync(store));
    }

    /// <summary>Las pruebas comparten la base: el servidor de una no puede cancelar el pedido con el que trabaja otra.</summary>
    [Fact]
    public async Task El_servidor_de_una_prueba_no_toca_los_pedidos_de_las_demas()
    {
        using var store = await TestStore.CreateAsync(api);
        await AddPickupAsync(store, api.Clock.GetUtcNow().AddMinutes(-1));

        await using var other = new ApiHost(database);
        using var browser = other.OpenBrowser();
        await browser.GetAsync("/health", Token);
        await Task.Delay(TimeSpan.FromSeconds(1), Token);

        Assert.Equal(PickupStatus.Pending, await StatusAsync(store));
    }

    private static Task AddPickupAsync(TestStore store, DateTimeOffset expiresAt) => store.EditAsync(db =>
    {
        db.Add(new PickupRequest
        {
            SalesDayId = store.DayId,
            PublicToken = ApiHost.Unique("solicitud"),
            CustomerName = "Luis",
            Phone = "8991234567",
            PhoneHash = ApiHost.Unique("telefono"),
            Items = [new NewItem(Guid.CreateVersion7(), store.ProductId, store.CategoryId, "Elote en vaso", null, 50, [])],
            Total = 50,
            Status = PickupStatus.Pending,
            CreatedAt = expiresAt - PickupRequest.Patience,
            ExpiresAt = expiresAt,
        });
        return Task.CompletedTask;
    });

    private static Task<PickupStatus> StatusAsync(TestStore store) =>
        store.QueryAsync(db => db.Set<PickupRequest>().Select(pickup => pickup.Status).SingleAsync(Token));
}
