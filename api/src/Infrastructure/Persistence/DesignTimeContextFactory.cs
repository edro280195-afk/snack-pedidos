using Microsoft.EntityFrameworkCore.Design;

namespace SnackPedidos.Infrastructure.Persistence;

/// <summary>Lo usa dotnet-ef para generar migraciones. No se conecta a ninguna base.</summary>
public sealed class DesignTimeContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args) =>
        PersistenceSetup.CreateContext("Host=localhost;Database=solo_para_generar_migraciones");
}
