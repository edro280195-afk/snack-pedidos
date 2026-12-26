using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace SnackPedidos.Infrastructure.Persistence;

public static class PersistenceSetup
{
    public const string HistoryTable = "migration_history";

    public static IServiceCollection AddPersistence(this IServiceCollection services, string connectionString)
    {
        services.AddScoped<BusinessContext>();
        services.AddScoped<IBusinessContext>(provider => provider.GetRequiredService<BusinessContext>());
        services.AddDbContext<AppDbContext>(
            options => Configure(options, connectionString), ServiceLifetime.Scoped, ServiceLifetime.Singleton);
        services.AddSingleton<BusinessDatabase>();
        services.AddSingleton(new DatabaseProbe(connectionString));
        return services;
    }

    public static DbContextOptionsBuilder Configure(DbContextOptionsBuilder options, string connectionString) =>
        options
            .UseNpgsql(connectionString, npgsql => npgsql.MigrationsHistoryTable(HistoryTable).EnableRetryOnFailure(3))
            .UseSnakeCaseNamingConvention()
            .AddInterceptors(new BusinessTransactionInterceptor());

    public static AppDbContext CreateContext(string connectionString, IBusinessContext? businessContext = null)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>();
        Configure(options, connectionString);
        return new AppDbContext(options.Options, businessContext ?? new BusinessContext());
    }
}
