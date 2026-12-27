using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Sync;

/// <summary>
/// Lo que se cambia en Administración no pasa por comandos, pero las pantallas también deben enterarse: quién trabaja
/// hoy y qué puede hacer. Sube la revisión y avisa después de cada cambio que salió bien.
/// </summary>
/// <param name="catalog">El cambio es del menú, así que las pantallas lo tienen que volver a pedir.</param>
public sealed class AnnounceChange(bool catalog = false) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var result = await next(context);
        var http = context.HttpContext;
        if (HttpMethods.IsGet(http.Request.Method) || result is IStatusCodeHttpResult { StatusCode: >= 400 })
        {
            return result;
        }

        var services = http.RequestServices;
        var db = services.GetRequiredService<AppDbContext>();
        var businessId = services.GetRequiredService<CurrentAccess>().BusinessId;

        // El cambio ya se guardó: que la persona cierre la página no debe dejar a las pantallas sin aviso.
        var revision = await db.InTransactionAsync(
            async token =>
            {
                var business = db.Set<Business>().Where(entity => entity.Id == businessId);
                await business.ExecuteUpdateAsync(
                    set => set
                        .SetProperty(entity => entity.Revision, entity => entity.Revision + 1)
                        .SetProperty(
                            entity => entity.CatalogRevision, entity => catalog ? entity.Revision + 1 : entity.CatalogRevision),
                    token);
                return await business.Select(entity => entity.Revision).SingleAsync(token);
            },
            CancellationToken.None);
        await services.GetRequiredService<DeviceNotifier>().ChangedAsync(businessId, revision, []);
        services.GetRequiredService<OrderPageUpdates>().Changed(businessId, [], everyone: true);
        return result;
    }
}
