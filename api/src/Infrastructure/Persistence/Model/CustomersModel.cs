using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Infrastructure.Persistence.Model;

internal static class CustomersModel
{
    /// <summary>Lo pedido no cambia después de mandarse, así que basta con comparar si es la misma lista.</summary>
    private static readonly JsonSerializerOptions ItemsJson = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };

    public static void Configure(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Visitor>().HasIndex(entity => new { entity.BusinessId, entity.TokenHash }).IsUnique();

        modelBuilder.Entity<CustomerBlock>(block =>
        {
            block.BelongsTo<Visitor>(nameof(CustomerBlock.VisitorId));
            block.BelongsTo<StaffMember>(nameof(CustomerBlock.CreatedBy));
            block.HasIndex(entity => new { entity.BusinessId, entity.PhoneHash });
        });

        modelBuilder.Entity<PickupRequest>(pickup =>
        {
            pickup.BelongsTo<SalesDay>(nameof(PickupRequest.SalesDayId));
            pickup.BelongsTo<Visitor>(nameof(PickupRequest.VisitorId));
            pickup.BelongsTo<StaffMember>(nameof(PickupRequest.ResolvedBy));
            pickup.HasIndex(entity => new { entity.BusinessId, entity.PublicToken }).IsUnique();
            pickup.HasIndex(entity => new { entity.BusinessId, entity.Status });
            pickup.HasIndex(entity => new { entity.BusinessId, entity.PhoneHash });
            pickup.Property(entity => entity.Items).HasColumnType("jsonb").HasConversion(
                items => JsonSerializer.Serialize(items, ItemsJson),
                text => JsonSerializer.Deserialize<List<NewItem>>(text, ItemsJson)!,
                new ValueComparer<IReadOnlyList<NewItem>>(
                    (one, other) => ReferenceEquals(one, other), items => items.Count, items => items));
        });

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
