using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Infrastructure.Persistence.Model;

internal static class CustomersModel
{
    public static void Configure(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Visitor>().HasIndex(entity => new { entity.BusinessId, entity.TokenHash }).IsUnique();

        modelBuilder.Entity<VisitorLink>(link =>
        {
            link.BelongsTo<Visitor>(nameof(VisitorLink.VisitorId));
            link.HasIndex(entity => new { entity.BusinessId, entity.CodeHash }).IsUnique();
        });

        modelBuilder.Entity<OrderFollower>(follower =>
        {
            follower.BelongsTo<CustomerOrder>(nameof(OrderFollower.OrderId));
            follower.BelongsTo<Visitor>(nameof(OrderFollower.VisitorId));
            follower.HasIndex(entity => new { entity.BusinessId, entity.OrderId, entity.VisitorId }).IsUnique();
        });

        modelBuilder.Entity<PushSubscription>(subscription =>
        {
            subscription.BelongsTo<Visitor>(nameof(PushSubscription.VisitorId));
            subscription.HasIndex(entity => new { entity.BusinessId, entity.Endpoint }).IsUnique();
        });

        modelBuilder.Entity<Notice>(notice =>
        {
            notice.BelongsTo<CustomerOrder>(nameof(Notice.OrderId));
            notice.BelongsTo<PushSubscription>(nameof(Notice.PushSubscriptionId));
            notice.HasIndex(entity => new { entity.Status, entity.SendAfter });
        });
    }
}
