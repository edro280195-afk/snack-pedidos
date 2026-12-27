using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Supplies;

/// <summary>Insumos, cuánto lleva cada producto, conteos y respuestas a los avisos.</summary>
public sealed class SupplyService(AppDbContext db, StockEditor editor)
{
    private const int MaxRecipeLines = 20;

    public Task<IResult> SaveAsync(Guid? id, SaveSupplyRequest request, CancellationToken cancellationToken) =>
        editor.SaveAsync(
            async (edit, token) =>
            {
                var purchaseUnit = Clean(request.PurchaseUnitName);
                if (SupplyRules.FindProblem(request.Name, purchaseUnit, request.PurchaseUnitQuantity, request.MinStock) is { } problem)
                {
                    return Problems.Invalid(problem);
                }

                var name = request.Name.Trim();
                if (request.Active && await db.Set<Supply>().AnyAsync(
                    other => other.Id != id && other.Active && other.Name.ToLower() == name.ToLower(), token))
                {
                    return Problems.Conflict("name_taken", "Ya tienes un insumo con ese nombre.");
                }

                Supply? supply;
                if (id is { } known)
                {
                    supply = await db.Set<Supply>().SingleOrDefaultAsync(entity => entity.Id == known, token);
                    if (supply is null)
                    {
                        return Problems.NotFound("No encontramos ese insumo");
                    }

                    if (supply.Unit != request.Unit)
                    {
                        return Problems.Invalid("La medida ya no se cambia. Quita este insumo y crea otro.");
                    }

                    await ConvertPricesAsync(supply, request.PurchaseUnitQuantity, token);
                }
                else
                {
                    if (request.Stock is not { } stock || SupplyRules.FindQuantityProblem(stock) is not null)
                    {
                        return Problems.Invalid("Escribe cuánto tienes hoy.");
                    }

                    supply = db.Add(new Supply { Name = name, Unit = request.Unit }).Entity;
                    StockBook.Count(db, supply, stock, edit.StaffMemberId, edit.At);
                }

                supply.Name = name;
                supply.MinStock = request.MinStock;
                supply.PurchaseUnitName = purchaseUnit;
                supply.PurchaseUnitQuantity = request.PurchaseUnitQuantity;
                supply.Active = request.Active;
                if (!request.Active)
                {
                    await ShoppingList.RemoveAsync(db, supply.Id, edit.At, token);
                }

                return id is null ? Results.Ok(new CreatedResponse(supply.Id)) : Results.NoContent();
            },
            cancellationToken);

    /// <summary>Lo que lleva un producto o una opción. Reemplaza lo que hubiera.</summary>
    public Task<IResult> SaveRecipeAsync(Guid? productId, Guid? optionItemId, SaveRecipeRequest request, CancellationToken cancellationToken) =>
        editor.SaveAsync(
            async (_, token) =>
            {
                var ids = request.Lines.Select(line => line?.SupplyId).OfType<Guid>().Distinct().ToList();
                if (ids.Count != request.Lines.Count || ids.Count > MaxRecipeLines
                    || request.Lines.Any(line => !SupplyRules.IsPositiveQuantity(line.Quantity)))
                {
                    return Problems.Invalid("Revisa las cantidades.");
                }

                if (productId is { } product
                    ? !await db.Set<Product>().AnyAsync(entity => entity.Id == product, token)
                    : !await db.Set<OptionItem>().AnyAsync(entity => entity.Id == optionItemId, token))
                {
                    return Problems.NotFound("No encontramos ese producto");
                }

                if (await db.Set<Supply>().CountAsync(supply => supply.Active && ids.Contains(supply.Id), token) != ids.Count)
                {
                    return Problems.NotFound("No encontramos ese insumo");
                }

                // Lo de un insumo que ya no se usa se queda: vuelve con él si lo reactivan.
                var current = await (
                    from line in db.Set<RecipeLine>()
                    join supply in db.Set<Supply>() on line.SupplyId equals supply.Id
                    where line.ProductId == productId && line.OptionItemId == optionItemId && supply.Active
                    select line).ToDictionaryAsync(line => line.SupplyId, token);
                db.RemoveRange(current.Values.Where(line => !ids.Contains(line.SupplyId)));
                foreach (var line in request.Lines)
                {
                    var saved = current.GetValueOrDefault(line.SupplyId)
                        ?? db.Add(new RecipeLine { ProductId = productId, OptionItemId = optionItemId, SupplyId = line.SupplyId }).Entity;
                    saved.Quantity = line.Quantity;
                }

                return Results.NoContent();
            },
            cancellationToken);

    public Task<IResult> CountAsync(Guid id, CountRequest request, CancellationToken cancellationToken) =>
        editor.SaveAsync((edit, token) => CountAsync(edit, id, request.Quantity, token), cancellationToken);

    public Task<IResult> ResolveAsync(Guid alertId, ResolveAlertRequest request, CancellationToken cancellationToken) =>
        editor.SaveAsync(
            async (edit, token) =>
            {
                var alert = await db.Set<StockAlert>().SingleOrDefaultAsync(entity => entity.Id == alertId, token);
                if (alert is null)
                {
                    return Problems.NotFound("No encontramos ese aviso");
                }

                // Después de contarlo todavía se puede decir "sí, comprar".
                var isPending = alert.State == StockAlertState.Open || (alert.State == StockAlertState.Counted && request.Answer == StockAnswer.Buy);
                if (alert.ClearedAt is not null || !isPending)
                {
                    return Problems.Conflict("alert_answered", "Ese aviso ya se contestó");
                }

                if (request.Answer == StockAnswer.Buy)
                {
                    await ShoppingList.AddAsync(db, alert.SupplyId, edit.At, token);
                }

                Answer(alert, request.Answer == StockAnswer.Buy ? StockAlertState.Confirmed : StockAlertState.Snoozed, edit);
                return Results.NoContent();
            },
            cancellationToken);

    private async Task<IResult> CountAsync(StockEdit edit, Guid supplyId, decimal counted, CancellationToken cancellationToken)
    {
        if (SupplyRules.FindQuantityProblem(counted) is { } problem)
        {
            return Problems.Invalid(problem);
        }

        var supply = await db.Set<Supply>().SingleOrDefaultAsync(entity => entity.Id == supplyId && entity.Active, cancellationToken);
        if (supply is null)
        {
            return Problems.NotFound("No encontramos ese insumo");
        }

        var reserved = (await StockSnapshot.ReadAsync(db, cancellationToken)).ReservedOf(supplyId);
        StockBook.Count(db, supply, counted, edit.StaffMemberId, edit.At);
        edit.Restocked.Add(supplyId);

        // Si sigue siendo poco, la app no vuelve a preguntar lo que alguien acaba de contar.
        var alert = await db.Set<StockAlert>().SingleOrDefaultAsync(entity => entity.SupplyId == supplyId && entity.ClearedAt == null, cancellationToken);
        var level = StockRules.LevelOf(counted - reserved, supply.MinStock);
        if (level is { } reached)
        {
            alert ??= db.Add(new StockAlert { SupplyId = supplyId, CreatedAt = edit.At }).Entity;
            alert.Level = reached;
            alert.Estimated = counted;
            alert.Reserved = reserved;
        }

        if (alert is not null)
        {
            Answer(alert, StockAlertState.Counted, edit);
        }

        var onList = await db.Set<ShoppingItem>().AnyAsync(item => item.SupplyId == supplyId && item.DoneAt == null, cancellationToken);
        return Results.Ok(new CountResponse(level, level is null ? null : alert!.Id, onList));
    }

    private static void Answer(StockAlert alert, StockAlertState state, StockEdit edit)
    {
        alert.State = state;
        alert.ResolvedBy = edit.StaffMemberId;
        alert.ResolvedAt = edit.At;
    }

    /// <summary>El último precio es de la unidad de compra: si la bolsa ahora trae el doble, cuesta el doble.</summary>
    private async Task ConvertPricesAsync(Supply supply, decimal? purchaseUnitQuantity, CancellationToken cancellationToken)
    {
        var before = StockRules.PricedQuantity(supply.Unit, supply.PurchaseUnitQuantity);
        var after = StockRules.PricedQuantity(supply.Unit, purchaseUnitQuantity);
        if (before == after)
        {
            return;
        }

        foreach (var link in await db.Set<SupplierSupply>().Where(link => link.SupplyId == supply.Id && link.LastPrice != null).ToListAsync(cancellationToken))
        {
            link.LastPrice = StockRules.PriceFor(after, link.LastPrice!.Value, before);
        }
    }

    private static string? Clean(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();
}
