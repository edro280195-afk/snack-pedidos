using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Supplies;

/// <summary>Proveedores, lista de compras y compras que no salieron de la caja.</summary>
public sealed class BuyingService(AppDbContext db, StockEditor editor, CurrentAccess access)
{
    private const string SupplierMissing = "No encontramos a ese proveedor";
    private const string SupplyMissing = "No encontramos ese insumo";

    public Task<IResult> SaveSupplierAsync(Guid? id, SaveSupplierRequest request, CancellationToken cancellationToken) =>
        editor.SaveAsync(
            async (_, token) =>
            {
                var (contact, phone) = (Clean(request.ContactName), Clean(request.Phone));
                var (address, note) = (Clean(request.Address), Clean(request.Note));
                if ((SupplyRules.FindSupplierProblem(request.Name, contact, phone, request.VisitDays)
                        ?? SupplyRules.FindPlaceProblem(address, request.Latitude, request.Longitude, note)) is { } problem)
                {
                    return Problems.Invalid(problem);
                }

                var supplyIds = request.SupplyIds.Distinct().ToList();
                if (await db.Set<Supply>().CountAsync(supply => supplyIds.Contains(supply.Id), token) != supplyIds.Count)
                {
                    return Problems.NotFound(SupplyMissing);
                }

                var supplier = id is { } known
                    ? await db.Set<Supplier>().SingleOrDefaultAsync(entity => entity.Id == known, token)
                    : db.Add(new Supplier { Name = request.Name }).Entity;
                if (supplier is null)
                {
                    return Problems.NotFound(SupplierMissing);
                }

                supplier.Name = request.Name.Trim();
                supplier.Kind = request.Kind;
                supplier.Address = address;
                supplier.Latitude = request.Latitude;
                supplier.Longitude = request.Longitude;
                supplier.Note = note;
                supplier.ContactName = contact;
                supplier.Phone = phone;
                supplier.VisitDays = [.. request.VisitDays.Distinct().Order()];
                supplier.Active = request.Active;
                var links = await db.Set<SupplierSupply>().Where(link => link.SupplierId == supplier.Id).ToListAsync(token);
                db.RemoveRange(links.Where(link => !supplyIds.Contains(link.SupplyId)));
                db.AddRange(supplyIds.Except(links.Select(link => link.SupplyId))
                    .Select(supplyId => new SupplierSupply { SupplierId = supplier.Id, SupplyId = supplyId }));
                return id is null ? Results.Ok(new CreatedResponse(supplier.Id)) : Results.NoContent();
            },
            cancellationToken);

    /// <summary>Lo agrega a la lista o cambia cuánto y a quién comprarle.</summary>
    public Task<IResult> PutOnListAsync(Guid supplyId, ShoppingRequest request, CancellationToken cancellationToken) =>
        editor.SaveAsync(
            async (edit, token) =>
            {
                if (request.Quantity is { } quantity && !SupplyRules.IsPositiveQuantity(quantity))
                {
                    return Problems.Invalid("Revisa la cantidad.");
                }

                if (!await db.Set<Supply>().AnyAsync(supply => supply.Id == supplyId && supply.Active, token))
                {
                    return Problems.NotFound(SupplyMissing);
                }

                if (request.SupplierId is { } supplierId && !await db.Set<Supplier>().AnyAsync(supplier => supplier.Id == supplierId && supplier.Active, token))
                {
                    return Problems.NotFound(SupplierMissing);
                }

                var item = await ShoppingList.AddAsync(db, supplyId, edit.At, token);
                item.Quantity = request.Quantity;
                item.SupplierId = request.SupplierId ?? item.SupplierId;
                return Results.NoContent();
            },
            cancellationToken);

    public Task<IResult> TakeOffListAsync(Guid supplyId, CancellationToken cancellationToken) =>
        editor.SaveAsync(
            async (edit, token) =>
            {
                if (!await db.Set<Supply>().AnyAsync(supply => supply.Id == supplyId, token))
                {
                    return Problems.NotFound(SupplyMissing);
                }

                await ShoppingList.RemoveAsync(db, supplyId, edit.At, token);
                return Results.NoContent();
            },
            cancellationToken);

    /// <summary>
    /// Pagada con otro dinero. La que se paga con el de la caja se registra en el mostrador, junto con su salida de
    /// efectivo: así se sabe de qué cajón salió.
    /// </summary>
    public Task<IResult> AddPurchaseAsync(PurchaseRequest request, CancellationToken cancellationToken) =>
        editor.SaveAsync(
            async (edit, token) =>
            {
                if (await db.Set<Purchase>().AnyAsync(purchase => purchase.Id == request.PurchaseId, token))
                {
                    return Results.NoContent();
                }

                if (await PurchaseBook.AddAsync(db, request, cashMovementId: null, edit.StaffMemberId, edit.At, token) is { } rejection)
                {
                    return Problems.Invalid(rejection.Reason, rejection.Code);
                }

                edit.Restocked.UnionWith(request.Lines.Select(line => line.SupplyId));
                return Results.NoContent();
            },
            cancellationToken);

    /// <summary>
    /// Qué se compró con dinero que ya había salido de la caja. Aquí no se mueve dinero: lo que sobró se recibe en el
    /// mostrador, y si costó más, el resto se pagó aparte.
    /// </summary>
    public Task<IResult> SettleAsync(Guid movementId, PurchaseRequest? request, CancellationToken cancellationToken) =>
        editor.SaveAsync(
            async (edit, token) =>
            {
                if (request is not null && await db.Set<Purchase>().AnyAsync(
                    purchase => purchase.Id == request.PurchaseId && purchase.CashMovementId == movementId, token))
                {
                    return Results.NoContent();
                }

                if (await PendingCash.FindAsync(db, movementId, token) is not { IsBought: false } pending)
                {
                    return Problems.Conflict(Rejections.PurchaseNotPending.Code, Rejections.PurchaseNotPending.Reason);
                }

                if (request is not null)
                {
                    var problem = await PurchaseBook.AddAsync(db, request, movementId, edit.StaffMemberId, edit.At, token)
                        ?? (MoneyRules.IsPositive(request.Total) ? null : Rejections.AmountInvalid);
                    if (problem is not null)
                    {
                        return Problems.Invalid(problem.Reason, problem.Code);
                    }

                    edit.Restocked.UnionWith(request.Lines.Select(line => line.SupplyId));
                }

                db.Add(new CashSettlement
                {
                    CashMovementId = movementId,
                    PurchaseId = request?.PurchaseId,
                    AwaitsReturn = request is not null && request.Total < pending.Left,
                    StaffMemberId = edit.StaffMemberId,
                    DeviceId = access.Device?.Id,
                    SignedIn = true,
                    CreatedAt = edit.At,
                });
                return Results.NoContent();
            },
            cancellationToken);

    private static string? Clean(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();
}
