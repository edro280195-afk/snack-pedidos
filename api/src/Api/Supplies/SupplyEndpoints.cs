using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Access;

namespace SnackPedidos.Api.Supplies;

public static class SupplyEndpoints
{
    public static void MapSupplies(this IEndpointRouteBuilder routes)
    {
        // Contar y contestar avisos lo hace cualquiera que esté trabajando.
        var shelf = routes.MapGroup("/api/admin").RequirePermission(Permission.CountSupplies);
        shelf.MapGet("/supplies/shelf", async (SupplyReader reader, CancellationToken cancellationToken) =>
            Results.Ok(await reader.ReadShelfAsync(cancellationToken)));
        shelf.MapPost("/supplies/{id:guid}/count", (Guid id, CountRequest request, SupplyService service, CancellationToken cancellationToken) =>
            service.CountAsync(id, request, cancellationToken));
        shelf.MapPost("/stock-alerts/{id:guid}/resolve", (Guid id, ResolveAlertRequest request, SupplyService service, CancellationToken cancellationToken) =>
            service.ResolveAsync(id, request, cancellationToken));

        var admin = routes.MapGroup("/api/admin").RequirePermission(Permission.ManageOperation);
        admin.MapGet("/supplies", async (SupplyReader reader, CancellationToken cancellationToken) =>
            Results.Ok(await reader.ReadAsync(cancellationToken)));
        admin.MapGet("/supplies/{id:guid}/history", async (Guid id, SupplyReader reader, CancellationToken cancellationToken) =>
            await reader.ReadHistoryAsync(id, cancellationToken) is { } history ? Results.Ok(history) : Problems.NotFound("No encontramos ese insumo"));
        admin.MapPost("/supplies", (SaveSupplyRequest request, SupplyService service, CancellationToken cancellationToken) =>
            service.SaveAsync(null, request, cancellationToken));
        admin.MapPut("/supplies/{id:guid}", (Guid id, SaveSupplyRequest request, SupplyService service, CancellationToken cancellationToken) =>
            service.SaveAsync(id, request, cancellationToken));
        admin.MapPut("/recipes/products/{id:guid}", (Guid id, SaveRecipeRequest request, SupplyService service, CancellationToken cancellationToken) =>
            service.SaveRecipeAsync(id, null, request, cancellationToken));
        admin.MapPut("/recipes/options/{id:guid}", (Guid id, SaveRecipeRequest request, SupplyService service, CancellationToken cancellationToken) =>
            service.SaveRecipeAsync(null, id, request, cancellationToken));

        admin.MapPost("/suppliers", (SaveSupplierRequest request, BuyingService service, CancellationToken cancellationToken) =>
            service.SaveSupplierAsync(null, request, cancellationToken));
        admin.MapPut("/suppliers/{id:guid}", (Guid id, SaveSupplierRequest request, BuyingService service, CancellationToken cancellationToken) =>
            service.SaveSupplierAsync(id, request, cancellationToken));
        admin.MapGet("/suppliers/{id:guid}/payments", async (Guid id, DateTimeOffset? before, SupplyReader reader, CancellationToken cancellationToken) =>
            await reader.ReadPaymentsAsync(id, before, cancellationToken) is { } payments
                ? Results.Ok(payments)
                : Problems.NotFound("No encontramos a ese proveedor"));
        admin.MapPut("/shopping-list/{supplyId:guid}", (Guid supplyId, ShoppingRequest request, BuyingService service, CancellationToken cancellationToken) =>
            service.PutOnListAsync(supplyId, request, cancellationToken));
        admin.MapDelete("/shopping-list/{supplyId:guid}", (Guid supplyId, BuyingService service, CancellationToken cancellationToken) =>
            service.TakeOffListAsync(supplyId, cancellationToken));
        admin.MapGet("/purchases", async (DateTimeOffset? before, SupplyReader reader, CancellationToken cancellationToken) =>
            Results.Ok(await reader.ReadPurchasesAsync(before, cancellationToken)));
        admin.MapPost("/purchases", (PurchaseRequest request, BuyingService service, CancellationToken cancellationToken) =>
            service.AddPurchaseAsync(request, cancellationToken));
        admin.MapPost("/pending-purchases/{movementId:guid}", (Guid movementId, SettlePurchaseRequest request, BuyingService service, CancellationToken cancellationToken) =>
            service.SettleAsync(movementId, request.Purchase, cancellationToken));
    }
}
