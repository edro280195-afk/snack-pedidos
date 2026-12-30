using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;

namespace SnackPedidos.Infrastructure.Persistence.Model;

internal static class SalesModel
{
    public static void Configure(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<SalesDay>(day =>
        {
            day.BelongsTo<StaffMember>(nameof(SalesDay.OpenedBy));
            day.BelongsTo<StaffMember>(nameof(SalesDay.ClosedBy));
            day.BelongsTo<Device>(nameof(SalesDay.OpenedDeviceId));
            day.BelongsTo<Device>(nameof(SalesDay.ClosedDeviceId));
            day.HasIndex(entity => new { entity.BusinessId, entity.LabelDate, entity.Sequence }).IsUnique();

            // Un negocio tiene como máximo un día abierto.
            day.HasIndex(entity => entity.BusinessId, "ix_sales_day_only_one_open")
                .HasDatabaseName("ix_sales_day_only_one_open")
                .IsUnique()
                .HasFilter("closed_at IS NULL");
            day.ToTable(table => table.HasCheckConstraint("ck_sales_day_opening_cash_positive", "opening_cash >= 0"));
        });

        modelBuilder.Entity<CashCount>(count =>
        {
            count.BelongsTo<SalesDay>(nameof(CashCount.SalesDayId));
            count.HasIndex(entity => new { entity.BusinessId, entity.SalesDayId, entity.Kind, entity.Attempt, entity.Denomination }).IsUnique();
            count.ToTable(table => table.HasCheckConstraint("ck_cash_count_values", "denomination > 0 AND quantity >= 0"));
        });

        modelBuilder.Entity<CashMovement>(movement =>
        {
            movement.BelongsTo<SalesDay>(nameof(CashMovement.SalesDayId));
            movement.BelongsTo<StaffMember>(nameof(CashMovement.StaffMemberId));
            movement.BelongsTo<Device>(nameof(CashMovement.DeviceId));
            movement.BelongsTo<Supplier>(nameof(CashMovement.SupplierId));

            // Las que salieron para comprar son pocas, y se buscan cada vez que un mostrador pide el estado.
            movement.HasIndex(entity => entity.BusinessId, "ix_cash_movement_needs_purchase")
                .HasDatabaseName("ix_cash_movement_needs_purchase")
                .HasFilter("needs_purchase");
            movement.ToTable(table =>
            {
                table.HasCheckConstraint("ck_cash_movement_amount_positive", "amount > 0");
                table.HasCheckConstraint("ck_cash_movement_only_out_buys", "kind = 'out' OR (supplier_id IS NULL AND NOT needs_purchase)");
            });
        });

        modelBuilder.Entity<CashSettlement>(settlement =>
        {
            settlement.BelongsTo<CashMovement>(nameof(CashSettlement.CashMovementId));
            settlement.BelongsTo<CashMovement>(nameof(CashSettlement.AdjustmentId));
            settlement.BelongsTo<Purchase>(nameof(CashSettlement.PurchaseId));
            settlement.BelongsTo<StaffMember>(nameof(CashSettlement.StaffMemberId));
            settlement.BelongsTo<Device>(nameof(CashSettlement.DeviceId));

            // Cada salida se anota una sola vez, y su sobrante se recibe una sola vez.
            settlement.HasIndex(entity => new { entity.BusinessId, entity.CashMovementId, entity.AwaitsReturn }).IsUnique();
            settlement.ToTable(table => table.HasCheckConstraint(
                "ck_cash_settlement_only_purchases_wait", "NOT awaits_return OR (purchase_id IS NOT NULL AND adjustment_id IS NULL)"));
        });

        modelBuilder.Entity<CustomerOrder>(order =>
        {
            order.BelongsTo<SalesDay>(nameof(CustomerOrder.SalesDayId));
            order.BelongsTo<StaffMember>(nameof(CustomerOrder.CreatedBy));
            order.HasIndex(entity => new { entity.BusinessId, entity.SalesDayId, entity.Folio, entity.FolioLetter })
                .IsUnique()
                .AreNullsDistinct(false);
            order.HasIndex(entity => new { entity.BusinessId, entity.PublicToken }).IsUnique();
            order.HasIndex(entity => new { entity.BusinessId, entity.Status, entity.CreatedAt });
            order.HasIndex(entity => new { entity.BusinessId, entity.Revision });

            // Lo que falta cobrar o devolver, aunque sea de un día anterior. Casi siempre está vacío.
            order.HasIndex(entity => entity.BusinessId, "ix_customer_order_with_balance")
                .HasDatabaseName("ix_customer_order_with_balance")
                .HasFilter("balance <> 0");
            order.ToTable(table => table.HasCheckConstraint("ck_customer_order_folio_positive", "folio > 0"));
        });

        modelBuilder.Entity<OrderItem>(item =>
        {
            item.BelongsTo<CustomerOrder>(nameof(OrderItem.OrderId));
            item.BelongsTo<Product>(nameof(OrderItem.ProductId));
            item.BelongsTo<Category>(nameof(OrderItem.CategoryId));
            item.BelongsTo<Photo>(nameof(OrderItem.PhotoId));
            item.ToTable(table => table.HasCheckConstraint("ck_order_item_unit_price_positive", "unit_price >= 0"));
            item.ToTable(table => table.HasCheckConstraint("ck_order_item_menu_price_positive", "menu_price >= 0"));
        });

        modelBuilder.Entity<OrderItemOption>(option =>
        {
            option.BelongsTo<OrderItem>(nameof(OrderItemOption.OrderItemId));
            option.BelongsTo<OptionItem>(nameof(OrderItemOption.OptionItemId));
        });

        modelBuilder.Entity<Payment>(payment =>
        {
            payment.BelongsTo<CustomerOrder>(nameof(Payment.OrderId));
            payment.BelongsTo<SalesDay>(nameof(Payment.SalesDayId));
            payment.BelongsTo<StaffMember>(nameof(Payment.StaffMemberId));
            payment.BelongsTo<Device>(nameof(Payment.DeviceId));
            payment.ToTable(table => table.HasCheckConstraint("ck_payment_amount_positive", "amount > 0"));
        });

        modelBuilder.Entity<OrderEvent>(history =>
        {
            history.BelongsTo<CustomerOrder>(nameof(OrderEvent.OrderId));
            history.BelongsTo<StaffMember>(nameof(OrderEvent.StaffMemberId));
            history.BelongsTo<Device>(nameof(OrderEvent.DeviceId));
        });
    }
}
