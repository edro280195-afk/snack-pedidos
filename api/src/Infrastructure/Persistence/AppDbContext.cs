using System.Data;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Common;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence.Model;

namespace SnackPedidos.Infrastructure.Persistence;

public sealed class AppDbContext : DbContext
{
    private readonly IBusinessContext _businessContext;

    public AppDbContext(DbContextOptions<AppDbContext> options, IBusinessContext businessContext)
        : base(options)
    {
        _businessContext = businessContext;

        // El negocio se fija por transacción. Sin esto, EF guarda un solo cambio sin abrir una y RLS lo rechaza.
        Database.AutoTransactionBehavior = AutoTransactionBehavior.Always;
    }

    public Guid? CurrentBusinessId => _businessContext.BusinessId;

    /// <summary>
    /// Toda lectura o escritura de un negocio pasa por aquí. Fuera de una transacción RLS no sabe
    /// de qué negocio se trata y no regresa nada.
    /// </summary>
    public Task<T> InTransactionAsync<T>(Func<CancellationToken, Task<T>> work, CancellationToken cancellationToken) =>
        InTransactionAsync(IsolationLevel.ReadCommitted, work, cancellationToken);

    public Task<T> InTransactionAsync<T>(
        IsolationLevel isolation, Func<CancellationToken, Task<T>> work, CancellationToken cancellationToken) =>
        Database.CreateExecutionStrategy().ExecuteAsync(
            async token =>
            {
                ChangeTracker.Clear();
                await using var transaction = await Database.BeginTransactionAsync(isolation, token);
                var result = await work(token);
                await transaction.CommitAsync(token);
                return result;
            },
            cancellationToken);

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        CheckOwnership();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        CheckOwnership();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder) =>
        configurationBuilder.Properties<decimal>().HavePrecision(10, 2);

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        PlatformModel.Configure(modelBuilder);
        CatalogModel.Configure(modelBuilder);
        SalesModel.Configure(modelBuilder);
        SuppliesModel.Configure(modelBuilder);
        SchedulesModel.Configure(modelBuilder);
        CustomersModel.Configure(modelBuilder);
        SyncModel.Configure(modelBuilder);
        ModelConventions.Apply(modelBuilder);

        modelBuilder.Entity<Business>().HasQueryFilter(business => business.Id == CurrentBusinessId);
        foreach (var type in modelBuilder.Model.GetEntityTypes().Select(entity => entity.ClrType).ToList())
        {
            if (typeof(BusinessEntity).IsAssignableFrom(type))
            {
                typeof(AppDbContext)
                    .GetMethod(nameof(FilterByBusiness), System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic)!
                    .MakeGenericMethod(type)
                    .Invoke(this, [modelBuilder]);
            }
        }
    }

    private void FilterByBusiness<TEntity>(ModelBuilder modelBuilder)
        where TEntity : BusinessEntity =>
        modelBuilder.Entity<TEntity>().HasQueryFilter(entity => entity.BusinessId == CurrentBusinessId);

    private void CheckOwnership()
    {
        foreach (var entry in ChangeTracker.Entries<IBusinessOwned>())
        {
            if (entry.State is EntityState.Unchanged or EntityState.Detached)
            {
                continue;
            }

            if (CurrentBusinessId is not { } businessId)
            {
                throw new InvalidOperationException("No hay un negocio activo para guardar cambios.");
            }

            if (entry.State == EntityState.Added && entry.Entity.BusinessId == Guid.Empty)
            {
                entry.Entity.BusinessId = businessId;
            }

            if (entry.Entity.BusinessId != businessId || entry.Property(owned => owned.BusinessId).OriginalValue != entry.Entity.BusinessId && entry.State != EntityState.Added)
            {
                throw new InvalidOperationException("Se intentó guardar un dato de otro negocio.");
            }
        }
    }
}
