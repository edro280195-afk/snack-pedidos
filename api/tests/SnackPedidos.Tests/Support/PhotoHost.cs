using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;
using SnackPedidos.Infrastructure.Photos;

namespace SnackPedidos.Tests.Support;

/// <summary>La API con un almacén real que habla el mismo idioma que Cloudflare R2.</summary>
public sealed class PhotoHost(DatabaseFixture database) : IAsyncLifetime
{
    private const int StoragePort = 9000;
    private const string Key = "llave_de_prueba";
    private const string Secret = "secreto_de_prueba";

    private readonly IContainer _container = new ContainerBuilder("rustfs/rustfs:1.1.0")
        .WithEnvironment("RUSTFS_ACCESS_KEY", Key)
        .WithEnvironment("RUSTFS_SECRET_KEY", Secret)
        .WithPortBinding(StoragePort, assignRandomHostPort: true)
        .WithWaitStrategy(Wait.ForUnixContainer().UntilHttpRequestIsSucceeded(request => request.ForPort(StoragePort).ForPath("/health/ready")))
        .Build();

    public ApiHost Api { get; private set; } = null!;

    public PhotoStorageSettings Settings { get; private set; } = null!;

    public async ValueTask InitializeAsync()
    {
        await _container.StartAsync();
        var endpoint = $"http://127.0.0.1:{_container.GetMappedPublicPort(StoragePort)}";
        Settings = new PhotoStorageSettings(endpoint, Key, Secret, "subidas", "fotos", $"{endpoint}/fotos");

        // Dos veces, porque el comando debe poder repetirse.
        await PhotoStorageSetup.PrepareAsync(Settings, [ApiHost.AppOrigin], CancellationToken.None);
        await PhotoStorageSetup.PrepareAsync(Settings, [ApiHost.AppOrigin], CancellationToken.None);
        Api = new ApiHost(database, Settings);
    }

    public async ValueTask DisposeAsync()
    {
        await Api.DisposeAsync();
        await _container.DisposeAsync();
    }
}
