using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Tests;

public sealed class AppDbContextTests(DatabaseFixture database)
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Cada_negocio_lee_solo_sus_productos()
    {
        await using var context = database.OpenAs(database.ShopA);

        var products = await context.InTransactionAsync(token => context.Set<Product>().ToListAsync(token), Token);

        Assert.Contains(products, product => product.Id == database.ShopA.ProductId);
        Assert.All(products, product => Assert.Equal(database.ShopA.BusinessId, product.BusinessId));
    }

    [Fact]
    public async Task Quitar_el_filtro_de_la_app_no_abre_los_datos_de_otro()
    {
        await using var context = database.OpenAs(database.ShopA);

        var businesses = await context.InTransactionAsync(
            token => context.Set<Product>().IgnoreQueryFilters().Select(product => product.BusinessId).Distinct().ToListAsync(token),
            Token);

        Assert.Equal([database.ShopA.BusinessId], businesses);
    }

    [Fact]
    public async Task Leer_sin_negocio_no_regresa_nada()
    {
        await using var context = database.OpenAs(null);

        Assert.Equal(0, await context.InTransactionAsync(
            token => context.Set<Product>().IgnoreQueryFilters().CountAsync(token), Token));
    }

    [Fact]
    public async Task Lo_nuevo_recibe_el_negocio_de_la_credencial()
    {
        var category = new Category { Name = "Bebidas", ArtKey = "agua" };
        await using var context = database.OpenAs(database.ShopA);

        context.Add(category);
        await context.SaveChangesAsync(Token);

        Assert.Equal(database.ShopA.BusinessId, category.BusinessId);
    }

    [Fact]
    public async Task No_se_guarda_un_dato_con_el_negocio_de_otro()
    {
        await using var context = database.OpenAs(database.ShopA);
        context.Add(new Category { BusinessId = database.ShopB.BusinessId, Name = "Ajena", ArtKey = "x" });

        await Assert.ThrowsAsync<InvalidOperationException>(() => context.SaveChangesAsync(Token));
    }

    [Fact]
    public async Task No_se_puede_mudar_un_dato_a_otro_negocio()
    {
        await using var context = database.OpenAs(database.ShopA);
        var category = await context.InTransactionAsync(
            token => context.Set<Category>().SingleAsync(entity => entity.Id == database.ShopA.CategoryId, token), Token);

        category.BusinessId = database.ShopB.BusinessId;

        await Assert.ThrowsAsync<InvalidOperationException>(() => context.SaveChangesAsync(Token));
    }

    [Fact]
    public async Task No_se_guarda_nada_sin_negocio()
    {
        await using var context = database.OpenAs(null);
        context.Add(new Category { Name = "Sin dueño", ArtKey = "x" });

        await Assert.ThrowsAsync<InvalidOperationException>(() => context.SaveChangesAsync(Token));
    }

    [Fact]
    public void Una_operacion_no_puede_cambiar_de_negocio()
    {
        var context = new BusinessContext();
        context.Use(Guid.CreateVersion7());

        Assert.Throws<InvalidOperationException>(() => context.Use(Guid.CreateVersion7()));
    }

    [Fact]
    public async Task Los_estados_se_guardan_con_texto_legible()
    {
        await using var context = database.OpenAs(database.ShopB);

        await context.InTransactionAsync(
            async token =>
            {
                var business = await context.Set<Business>().SingleAsync(token);
                business.PlanStatus = PlanStatus.PastDue;
                return await context.SaveChangesAsync(token);
            },
            Token);

        var (stored, read) = await context.InTransactionAsync(
            async token => (
                await context.Database.SqlQuery<string>($"SELECT plan_status AS \"Value\" FROM business").SingleAsync(token),
                await context.Set<Business>().Select(business => business.PlanStatus).SingleAsync(token)),
            Token);
        Assert.Equal("past_due", stored);
        Assert.Equal(PlanStatus.PastDue, read);
    }

    [Fact]
    public void El_modelo_coincide_con_las_migraciones()
    {
        using var context = database.OpenAs(null);

        Assert.False(context.Database.HasPendingModelChanges());
    }
}
