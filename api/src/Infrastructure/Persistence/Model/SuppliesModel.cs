using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;

namespace SnackPedidos.Infrastructure.Persistence.Model;

internal static class SuppliesModel
{
    public static void Configure(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Supplier>(supplier =>
        {
            supplier.Property(entity => entity.Latitude).HasPrecision(9, 6);
            supplier.Property(entity => entity.Longitude).HasPrecision(9, 6);
        });

        modelBuilder.Entity<Supply>(supply =>
        {
            IsQuantity(supply.Property(entity => entity.PurchaseUnitQuantity));
            IsQuantity(supply.Property(entity => entity.EstimatedStock));
            IsQuantity(supply.Property(entity => entity.MinStock));
        });

        modelBuilder.Entity<RecipeLine>(line =>
        {
            line.BelongsTo<Product>(nameof(RecipeLine.ProductId));
            line.BelongsTo<OptionItem>(nameof(RecipeLine.OptionItemId));
            line.BelongsTo<Supply>(nameof(RecipeLine.SupplyId));
            line.HasIndex(entity => new { entity.BusinessId, entity.ProductId, entity.OptionItemId, entity.SupplyId })
                .IsUnique()
                .AreNullsDistinct(false);
            IsQuantity(line.Property(entity => entity.Quantity));
            line.ToTable(table =>
            {
                table.HasCheckConstraint("ck_recipe_line_one_owner", "num_nonnulls(product_id, option_item_id) = 1");
                table.HasCheckConstraint("ck_recipe_line_quantity_positive", "quantity > 0");
            });
        });

        modelBuilder.Entity<StockMovement>(movement =>
        {
            movement.BelongsTo<Supply>(nameof(StockMovement.SupplyId));
            movement.BelongsTo<OrderItem>(nameof(StockMovement.OrderItemId));
            movement.BelongsTo<Purchase>(nameof(StockMovement.PurchaseId));
            movement.BelongsTo<StaffMember>(nameof(StockMovement.StaffMemberId));
            movement.HasIndex(entity => new { entity.BusinessId, entity.SupplyId, entity.CreatedAt });
            IsQuantity(movement.Property(entity => entity.Quantity));
        });

        modelBuilder.Entity<StockAlert>(alert =>
        {
            alert.BelongsTo<Supply>(nameof(StockAlert.SupplyId));
            alert.BelongsTo<StaffMember>(nameof(StockAlert.ResolvedBy));
            IsQuantity(alert.Property(entity => entity.Estimated));
            IsQuantity(alert.Property(entity => entity.Reserved));

            // Un insumo tiene como máximo un aviso vigente.
            alert.HasIndex(entity => new { entity.BusinessId, entity.SupplyId }, "ix_stock_alert_only_one_current")
                .HasDatabaseName("ix_stock_alert_only_one_current")
                .IsUnique()
                .HasFilter("cleared_at IS NULL");
        });

        modelBuilder.Entity<SupplierSupply>(link =>
        {
            link.BelongsTo<Supplier>(nameof(SupplierSupply.SupplierId));
            link.BelongsTo<Supply>(nameof(SupplierSupply.SupplyId));
            link.HasIndex(entity => new { entity.BusinessId, entity.SupplierId, entity.SupplyId }).IsUnique();
        });

        modelBuilder.Entity<ShoppingItem>(item =>
        {
            item.BelongsTo<Supply>(nameof(ShoppingItem.SupplyId));
            item.BelongsTo<Supplier>(nameof(ShoppingItem.SupplierId));
            IsQuantity(item.Property(entity => entity.Quantity));

            // Lo que falta comprar aparece una sola vez en la lista.
            item.HasIndex(entity => new { entity.BusinessId, entity.SupplyId }, "ix_shopping_item_only_one_pending")
                .HasDatabaseName("ix_shopping_item_only_one_pending")
                .IsUnique()
                .HasFilter("done_at IS NULL");
        });

        modelBuilder.Entity<Purchase>(purchase =>
        {
            purchase.BelongsTo<Supplier>(nameof(Purchase.SupplierId));
            purchase.BelongsTo<CashMovement>(nameof(Purchase.CashMovementId));
            purchase.BelongsTo<StaffMember>(nameof(Purchase.StaffMemberId));
            purchase.HasIndex(entity => new { entity.BusinessId, entity.CreatedAt });
        });

        modelBuilder.Entity<PurchaseLine>(line =>
        {
            line.BelongsTo<Purchase>(nameof(PurchaseLine.PurchaseId));
            line.BelongsTo<Supply>(nameof(PurchaseLine.SupplyId));
            IsQuantity(line.Property(entity => entity.Quantity));
            line.ToTable(table => table.HasCheckConstraint("ck_purchase_line_quantity_positive", "quantity > 0"));
        });
    }

    private static void IsQuantity<TProperty>(PropertyBuilder<TProperty> property) => property.HasPrecision(12, 3);
}
