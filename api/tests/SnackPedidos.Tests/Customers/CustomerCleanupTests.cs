using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SnackPedidos.Api.Customers;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Customers;

/// <summary>A los 90 días se olvidan los nombres y a quien no regresó. Las ventas se quedan.</summary>
public sealed class CustomerCleanupTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Olvida_lo_viejo_y_conserva_lo_reciente()
    {
        using var store = await TestStore.CreateAsync(api);
        var (oldOrder, oldItem) = await FollowAsync(store, 1);
        var (newOrder, newItem) = await FollowAsync(store, 2);
        await store.FinishAsync(oldOrder, oldItem);
        await store.FinishAsync(newOrder, newItem);
        var old = DateTimeOffset.UtcNow.AddDays(-91);
        await store.QueryAsync(async db =>
        {
            var visitorId = await db.Set<OrderFollower>().Where(follower => follower.OrderId == oldOrder).Select(follower => follower.VisitorId).SingleAsync(Token);
            await db.Set<Visitor>().Where(visitor => visitor.Id == visitorId).ExecuteUpdateAsync(set => set.SetProperty(visitor => visitor.LastSeenAt, old), Token);
            return await db.Set<CustomerOrder>().Where(order => order.Id == oldOrder).ExecuteUpdateAsync(set => set.SetProperty(order => order.CreatedAt, old), Token);
        });

        var cleanup = api.Services.GetRequiredService<CustomerCleanup>();
        await cleanup.CleanAsync(Token);
        await cleanup.CleanAsync(Token);

        var names = await store.QueryAsync(db => db.Set<CustomerOrder>().ToDictionaryAsync(order => order.Id, order => order.CustomerName, Token));
        Assert.Null(names[oldOrder]);
        Assert.Equal("Ana", names[newOrder]);
        Assert.Equal((1, 1, 1, 1), await store.QueryAsync(async db => (
            await db.Set<Visitor>().CountAsync(Token),
            await db.Set<PushSubscription>().CountAsync(Token),
            await db.Set<OrderFollower>().CountAsync(Token),
            await db.Set<Notice>().CountAsync(Token))));
        Assert.Equal(newOrder, await store.QueryAsync(db => db.Set<OrderFollower>().Select(follower => follower.OrderId).SingleAsync(Token)));
    }

    private async Task<(Guid OrderId, Guid ItemId)> FollowAsync(TestStore store, int folio)
    {
        var (orderId, itemId) = await store.SellAsync(folio);
        using var phone = new TestPhone(api, store.Shop.Slug);
        await phone.SubscribeAsync(await store.TokenOfAsync(orderId));
        return (orderId, itemId);
    }
}
