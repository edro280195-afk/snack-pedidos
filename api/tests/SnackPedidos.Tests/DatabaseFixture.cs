using Npgsql;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Tests;
using Testcontainers.PostgreSql;

[assembly: AssemblyFixture(typeof(DatabaseFixture))]

namespace SnackPedidos.Tests;

/// <summary>PostgreSQL real, preparado igual que en producción y con dos negocios sembrados.</summary>
public sealed class DatabaseFixture : IAsyncLifetime
{
    private readonly PostgreSqlContainer _container = new PostgreSqlBuilder("postgres:18.4").Build();

    public string AdminConnection { get; private set; } = string.Empty;
    public string AppConnection { get; private set; } = string.Empty;
    public Shop ShopA { get; } = new("elotes-luna");
    public Shop ShopB { get; } = new("papas-sol");

    public async ValueTask InitializeAsync()
    {
        await _container.StartAsync();
        AdminConnection = _container.GetConnectionString();
        AppConnection = new NpgsqlConnectionStringBuilder(AdminConnection)
        {
            Username = RowSecurity.RuntimeRole,
            Password = "con'comilla y espacio",
        }.ConnectionString;

        await DatabaseSetup.PrepareAsync(AdminConnection, AppConnection, CancellationToken.None);
        await SeedAsync(ShopA);
        await SeedAsync(ShopB);
    }

    public ValueTask DisposeAsync() => _container.DisposeAsync();

    /// <summary>Contexto con el rol de la app, como lo usa cada petición.</summary>
    public AppDbContext OpenAs(Shop? shop)
    {
        var business = new BusinessContext();
        if (shop is not null)
        {
            business.Use(shop.BusinessId);
        }

        return PersistenceSetup.CreateContext(AppConnection, business);
    }

    public async Task<NpgsqlConnection> OpenConnectionAsync(string connectionString)
    {
        var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(TestContext.Current.CancellationToken);
        return connection;
    }

    private async Task SeedAsync(Shop shop)
    {
        var now = DateTimeOffset.UtcNow;
        var business = new BusinessContext();
        business.Use(shop.BusinessId);
        await using var context = PersistenceSetup.CreateContext(AppConnection, business);

        context.Add(new Business
        {
            Id = shop.BusinessId,
            Name = shop.Slug,
            Slug = shop.Slug,
            Timezone = "America/Monterrey",
            VapidPublicKey = "publica",
            VapidPrivateKeyEncrypted = "cifrada",
            CreatedAt = now,
        });
        context.Add(new StaffMember { Id = shop.StaffId, Name = "Dueño", Role = StaffRole.Owner, CreatedAt = now });
        context.Add(new Category { Id = shop.CategoryId, Name = "Elotes", ArtKey = "elote" });
        context.Add(new Product { Id = shop.ProductId, CategoryId = shop.CategoryId, Name = "Elote en vaso", BasePrice = 55 });
        context.Add(new Device { Id = shop.DeviceId, Name = "Mostrador", Role = DeviceRole.Counter, Letter = "A", TokenHash = shop.Slug, CreatedAt = now });
        context.Add(new SalesDay
        {
            Id = shop.SalesDayId,
            LabelDate = new DateOnly(2027, 1, 1),
            OpenedAt = now,
            OpenedBy = shop.StaffId,
            OpenedDeviceId = shop.DeviceId,
            OpeningCash = 500,
        });
        await context.SaveChangesAsync();
    }
}

public sealed record Shop(string Slug)
{
    public Guid BusinessId { get; } = Guid.CreateVersion7();
    public Guid StaffId { get; } = Guid.CreateVersion7();
    public Guid CategoryId { get; } = Guid.CreateVersion7();
    public Guid ProductId { get; } = Guid.CreateVersion7();
    public Guid DeviceId { get; } = Guid.CreateVersion7();
    public Guid SalesDayId { get; } = Guid.CreateVersion7();
}
