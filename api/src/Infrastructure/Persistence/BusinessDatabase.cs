using Microsoft.EntityFrameworkCore;

namespace SnackPedidos.Infrastructure.Persistence;

/// <summary>
/// Abre un contexto para un negocio distinto al de la petición, o sin negocio. Se usa solo al entrar, cuando
/// todavía no hay una credencial que diga a quién pertenece.
/// </summary>
public sealed class BusinessDatabase(DbContextOptions<AppDbContext> options)
{
    public AppDbContext Open(Guid? businessId)
    {
        var business = new BusinessContext();
        if (businessId is { } id)
        {
            business.Use(id);
        }

        return new AppDbContext(options, business);
    }
}
