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
        modelBuilder.Entity<Supplier>();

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
            IsQuantity(movement.Property(entity => entity.Quantity));
        });

        modelBuilder.Entity<StockAlert>(alert =>
        {
            alert.BelongsTo<Supply>(nameof(StockAlert.SupplyId));
            alert.BelongsTo<StaffMember>(nameof(StockAlert.ResolvedBy));
            IsQuantity(alert.Property(entity => entity.Estimated));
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
        });

        modelBuilder.Entity<Purchase>(purchase =>
        {
            purchase.BelongsTo<Supplier>(nameof(Purchase.SupplierId));
            purchase.BelongsTo<CashMovement>(nameof(Purchase.CashMovementId));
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
