using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Catalog;

namespace SnackPedidos.Infrastructure.Persistence.Model;

internal static class CatalogModel
{
    public static void Configure(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Category>();
        modelBuilder.Entity<Photo>();

        modelBuilder.Entity<Product>(product =>
        {
            product.BelongsTo<Category>(nameof(Product.CategoryId));
            product.BelongsTo<Photo>(nameof(Product.PhotoId));
            product.ToTable(table => table.HasCheckConstraint("ck_product_base_price_positive", "base_price >= 0"));
        });

        modelBuilder.Entity<OptionGroup>().ToTable(table =>
            table.HasCheckConstraint("ck_option_group_limits", "min_select >= 0 AND max_select >= 1 AND max_select >= min_select"));

        modelBuilder.Entity<OptionItem>().BelongsTo<OptionGroup>(nameof(OptionItem.OptionGroupId));

        modelBuilder.Entity<ProductOptionGroup>(link =>
        {
            link.BelongsTo<Product>(nameof(ProductOptionGroup.ProductId));
            link.BelongsTo<OptionGroup>(nameof(ProductOptionGroup.OptionGroupId));
            link.HasIndex(entity => new { entity.BusinessId, entity.ProductId, entity.OptionGroupId }).IsUnique();
        });
    }
}
