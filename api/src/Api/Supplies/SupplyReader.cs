using System.Data;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Supplies;

public sealed class SupplyReader(AppDbContext db, CurrentAccess access, TimeProvider clock)
{
    private const int PageSize = 30;
    private const int MonthDays = 30;
    private const int HistorySize = 30;

    public Task<AdminSupplies> ReadAsync(CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            IsolationLevel.RepeatableRead,
            async token =>
            {
                var stock = await StockSnapshot.ReadAsync(db, token);
                var supplies = await db.Set<Supply>().AsNoTracking().OrderBy(supply => supply.Name).ToListAsync(token);
                var lines = await (
                    from line in db.Set<RecipeLine>()
                    join supply in db.Set<Supply>() on line.SupplyId equals supply.Id
                    where supply.Active
                    orderby supply.Name
                    select line).AsNoTracking().ToListAsync(token);
                var suppliers = await db.Set<Supplier>().AsNoTracking().OrderBy(supplier => supplier.Name).ToListAsync(token);
                var supplied = await ReadSuppliedAsync(token);
                return new AdminSupplies(
                    [.. supplies.Select(supply => Show(supply, stock))],
                    Group(lines.Where(line => line.ProductId is not null), line => line.ProductId!.Value),
                    Group(lines.Where(line => line.OptionItemId is not null), line => line.OptionItemId!.Value),
                    await ReadServingsAsync(stock, token),
                    await ReadAlertsAsync(db, token),
                    [
                        .. suppliers.Select(supplier => new AdminSupplier(
                            supplier.Id,
                            supplier.Name,
                            supplier.Kind,
                            supplier.Address,
                            supplier.Latitude,
                            supplier.Longitude,
                            supplier.Note,
                            supplier.ContactName,
                            supplier.Phone,
                            supplier.VisitDays,
                            supplier.Active,
                            [.. supplied[supplier.Id]])),
                    ],
                    await ReadShoppingListAsync(token),
                    await ReadPendingAsync(token));
            },
            cancellationToken);

    public Task<SupplyShelf> ReadShelfAsync(CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                var supplies = await db.Set<Supply>()
                    .Where(supply => supply.Active)
                    .OrderBy(supply => supply.Name)
                    .Select(supply => new ShelfSupply(
                        supply.Id, supply.Name, supply.Unit, supply.PurchaseUnitName, supply.PurchaseUnitQuantity, supply.EstimatedStock))
                    .ToListAsync(token);

                // Cuánto cuesta cada cosa solo le sirve a quien la paga.
                if (!access.Can(Permission.MoveCash))
                {
                    return new SupplyShelf(supplies, [], []);
                }

                var supplied = await ReadSuppliedAsync(token);
                var suppliers = await db.Set<Supplier>()
                    .Where(supplier => supplier.Active)
                    .OrderBy(supplier => supplier.Name)
                    .Select(supplier => new { supplier.Id, supplier.Name })
                    .ToListAsync(token);
                return new SupplyShelf(
                    supplies,
                    [.. suppliers.Select(supplier => new ShelfSupplier(supplier.Id, supplier.Name, [.. supplied[supplier.Id]]))],
                    await ReadShoppingListAsync(token));
            },
            cancellationToken);

    /// <returns>Nulo si ese insumo no existe.</returns>
    public Task<SupplyHistory?> ReadHistoryAsync(Guid id, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                var supply = await db.Set<Supply>().AsNoTracking().SingleOrDefaultAsync(entity => entity.Id == id, token);
                if (supply is null)
                {
                    return null;
                }

                var movements = db.Set<StockMovement>().Where(movement => movement.SupplyId == id);
                var totals = await movements
                    .Where(movement => movement.CreatedAt >= supply.LastCountedAt && movement.Kind != StockMovementKind.Count)
                    .GroupBy(movement => movement.Kind)
                    .Select(group => new { Kind = group.Key, Quantity = group.Sum(movement => movement.Quantity) })
                    .ToDictionaryAsync(line => line.Kind, line => line.Quantity, token);
                var entries = await (
                    from movement in movements
                    where movement.Kind == StockMovementKind.Count || movement.Kind == StockMovementKind.Purchase
                    join staff in db.Set<StaffMember>() on movement.StaffMemberId equals staff.Id into people
                    from staff in people.DefaultIfEmpty()
                    join purchase in db.Set<Purchase>() on movement.PurchaseId equals purchase.Id into purchases
                    from purchase in purchases.DefaultIfEmpty()
                    join supplier in db.Set<Supplier>() on purchase.SupplierId equals supplier.Id into suppliers
                    from supplier in suppliers.DefaultIfEmpty()
                    orderby movement.CreatedAt descending
                    select new SupplyHistoryEntry(
                        movement.Id,
                        movement.Kind,
                        movement.Kind == StockMovementKind.Count && !movements.Any(other => other.CreatedAt < movement.CreatedAt),
                        movement.Quantity,
                        movement.CreatedAt,
                        staff.Name,
                        supplier.Name))
                    .Take(HistorySize)
                    .ToListAsync(token);
                return new SupplyHistory(
                    -(totals.GetValueOrDefault(StockMovementKind.Use) + totals.GetValueOrDefault(StockMovementKind.UndoUse)),
                    -totals.GetValueOrDefault(StockMovementKind.Waste),
                    totals.GetValueOrDefault(StockMovementKind.Purchase),
                    entries);
            },
            cancellationToken);

    /// <param name="before">Para seguir desde la última que ya se vio.</param>
    public Task<PurchasePage> ReadPurchasesAsync(DateTimeOffset? before, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                var limit = before?.ToUniversalTime();
                var found = await (
                    from purchase in db.Set<Purchase>()
                    where limit == null || purchase.CreatedAt < limit
                    join staff in db.Set<StaffMember>() on purchase.StaffMemberId equals staff.Id
                    join supplier in db.Set<Supplier>() on purchase.SupplierId equals supplier.Id into suppliers
                    from supplier in suppliers.DefaultIfEmpty()
                    orderby purchase.CreatedAt descending
                    select new { Purchase = purchase, Person = staff.Name, Supplier = (string?)supplier.Name })
                    .Take(PageSize + 1)
                    .ToListAsync(token);
                var page = found.Take(PageSize).ToList();
                var ids = page.ConvertAll(row => row.Purchase.Id);

                // Con ajuste, la caja ya quedó al centavo. Sin él, lo que sobró no regresó o lo que faltó se pagó aparte.
                var settlements = db.Set<CashSettlement>();
                var unadjusted = await (
                    from settlement in settlements
                    where settlement.PurchaseId != null
                        && ids.Contains(settlement.PurchaseId.Value)
                        && !settlements.Any(other => other.CashMovementId == settlement.CashMovementId && other.AdjustmentId != null)
                    join movement in db.Set<CashMovement>() on settlement.CashMovementId equals movement.Id
                    select new
                    {
                        PurchaseId = settlement.PurchaseId!.Value,
                        movement.Amount,
                        AwaitsReturn = !settlements.Any(other => other.CashMovementId == settlement.CashMovementId && !other.AwaitsReturn),
                    }).ToDictionaryAsync(row => row.PurchaseId, token);
                var lines = (await db.Set<PurchaseLine>().AsNoTracking()
                    .Where(line => ids.Contains(line.PurchaseId))
                    .ToListAsync(token)).ToLookup(line => line.PurchaseId, line => new PurchaseLineView(line.SupplyId, line.Quantity, line.Price));
                return new PurchasePage(
                    [
                        .. page.Select(row => new PurchaseView(
                            row.Purchase.Id,
                            row.Purchase.CreatedAt,
                            row.Supplier,
                            row.Person,
                            row.Purchase.Total,
                            row.Purchase.CashMovementId is not null,
                            unadjusted.TryGetValue(row.Purchase.Id, out var taken) ? taken.Amount - row.Purchase.Total : 0,
                            taken?.AwaitsReturn ?? false,
                            [.. lines[row.Purchase.Id]])),
                    ],
                    found.Count > PageSize);
            },
            cancellationToken);

    /// <summary>Cuánto se le ha pagado a un proveedor, cuándo y quién sacó el dinero.</summary>
    /// <param name="before">Para seguir desde el último que ya se vio.</param>
    /// <returns>Nulo si ese proveedor no existe.</returns>
    public Task<SupplierPayments?> ReadPaymentsAsync(Guid supplierId, DateTimeOffset? before, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            IsolationLevel.RepeatableRead,
            async token =>
            {
                if (!await db.Set<Supplier>().AnyAsync(supplier => supplier.Id == supplierId, token))
                {
                    return null;
                }

                var limit = before?.ToUniversalTime();
                var monthAgo = clock.GetUtcNow().AddDays(-MonthDays);

                // Lo que se pagó practicando no fue dinero de verdad.
                var started = await db.Set<Business>().Select(business => business.PracticeEndedAt).SingleAsync(token);
                var purchases = db.Set<Purchase>()
                    .Where(purchase => purchase.SupplierId == supplierId && (started == null || purchase.CreatedAt >= started));

                // Lo que ya tiene su compra se cuenta por lo que costó. Si no se compró nada, todo regresó y no hubo pago.
                var payments =
                    from movement in db.Set<CashMovement>()
                    where movement.SupplierId == supplierId
                        && (started == null || movement.CreatedAt >= started)
                        && !db.Set<Purchase>().Any(purchase => purchase.CashMovementId == movement.Id)
                    join settlement in db.Set<CashSettlement>() on movement.Id equals settlement.CashMovementId into settlements
                    from settlement in settlements.DefaultIfEmpty()
                    where settlement == null || settlement.AdjustmentId == null
                    select new { Movement = movement, Pending = movement.NeedsPurchase && settlement == null };

                var bought = await (
                    from purchase in purchases
                    where limit == null || purchase.CreatedAt < limit
                    join movement in db.Set<CashMovement>() on purchase.CashMovementId equals movement.Id into movements
                    from movement in movements.DefaultIfEmpty()
                    join staff in db.Set<StaffMember>() on (movement == null ? purchase.StaffMemberId : movement.StaffMemberId) equals staff.Id
                    orderby purchase.CreatedAt descending
                    select new SupplierPayment(
                        purchase.Id,
                        purchase.CreatedAt,
                        staff.Name,
                        purchase.Total,
                        purchase.CashMovementId == null ? SupplierPaymentKind.PurchaseAside : SupplierPaymentKind.Purchase))
                    .Take(PageSize + 1)
                    .ToListAsync(token);
                var paid = await (
                    from payment in payments
                    where limit == null || payment.Movement.CreatedAt < limit
                    join staff in db.Set<StaffMember>() on payment.Movement.StaffMemberId equals staff.Id
                    orderby payment.Movement.CreatedAt descending
                    select new SupplierPayment(
                        payment.Movement.Id,
                        payment.Movement.CreatedAt,
                        staff.Name,
                        payment.Movement.Amount,
                        payment.Pending ? SupplierPaymentKind.Pending : SupplierPaymentKind.Payment))
                    .Take(PageSize + 1)
                    .ToListAsync(token);
                var lastMonth = await purchases.Where(purchase => purchase.CreatedAt >= monthAgo).SumAsync(purchase => purchase.Total, token)
                    + await payments.Where(payment => payment.Movement.CreatedAt >= monthAgo).SumAsync(payment => payment.Movement.Amount, token);
                List<SupplierPayment> found = [.. bought.Concat(paid).OrderByDescending(payment => payment.At)];
                return new SupplierPayments(lastMonth, [.. found.Take(PageSize)], found.Count > PageSize);
            },
            cancellationToken);

    private async Task<IReadOnlyList<AdminPendingPurchase>> ReadPendingAsync(CancellationToken cancellationToken)
    {
        var pending = await PendingCash.ReadAsync(db, cancellationToken);
        var ids = pending.Select(entry => entry.Movement.StaffMemberId).Distinct().ToList();
        var names = ids.Count == 0
            ? []
            : await db.Set<StaffMember>().Where(staff => ids.Contains(staff.Id)).ToDictionaryAsync(staff => staff.Id, staff => staff.Name, cancellationToken);
        return pending.ConvertAll(entry => new AdminPendingPurchase(
            entry.Movement.Id,
            entry.Movement.SupplierId,
            entry.Movement.Reason,
            entry.Left,
            entry.IsBought,
            names[entry.Movement.StaffMemberId],
            entry.Movement.CreatedAt));
    }

    /// <summary>Los avisos sin contestar, primero lo que ya se terminó. Son los mismos en todas las pantallas.</summary>
    internal static async Task<IReadOnlyList<StockAlertView>> ReadAlertsAsync(AppDbContext db, CancellationToken cancellationToken)
    {
        var alerts = await (
            from alert in db.Set<StockAlert>()
            join supply in db.Set<Supply>() on alert.SupplyId equals supply.Id
            where alert.State == StockAlertState.Open && alert.ClearedAt == null
            orderby alert.Level descending, alert.CreatedAt
            select new { Alert = alert, Supply = supply }).AsNoTracking().ToListAsync(cancellationToken);
        var finished = alerts.Where(row => row.Alert.Level == StockAlertLevel.Out).Select(row => row.Supply.Id).ToList();
        var products = finished.Count == 0
            ? Enumerable.Empty<(Guid SupplyId, Guid ProductId)>().ToLookup(line => line.SupplyId, line => line.ProductId)
            : (await (
                from line in db.Set<RecipeLine>()
                join product in db.Set<Product>() on line.ProductId equals product.Id
                where finished.Contains(line.SupplyId) && product.Active && product.Available
                orderby product.SortOrder, product.Name
                select new { line.SupplyId, product.Id }).ToListAsync(cancellationToken)).ToLookup(line => line.SupplyId, line => line.Id);
        return
        [
            .. alerts.Select(row => new StockAlertView(
                row.Alert.Id,
                row.Supply.Id,
                row.Supply.Name,
                row.Supply.Unit,
                row.Supply.PurchaseUnitName,
                row.Supply.PurchaseUnitQuantity,
                row.Alert.Level,
                row.Alert.Estimated,
                row.Alert.Reserved,
                [.. products[row.Supply.Id]])),
        ];
    }

    private static AdminSupply Show(Supply supply, StockSnapshot stock) => new(
        supply.Id,
        supply.Name,
        supply.Unit,
        supply.PurchaseUnitName,
        supply.PurchaseUnitQuantity,
        supply.MinStock,
        supply.EstimatedStock,
        stock.ReservedOf(supply.Id),
        supply.Active ? StockRules.LevelOf(stock.AvailableOf(supply.Id), supply.MinStock) : null,
        supply.LastCountedAt,
        supply.Active);

    private static List<Recipe> Group(IEnumerable<RecipeLine> lines, Func<RecipeLine, Guid> owner) =>
        [.. lines.GroupBy(owner).Select(group => new Recipe(group.Key, [.. group.Select(line => new RecipeAmount(line.SupplyId, line.Quantity))]))];

    private Task<List<ShoppingItemView>> ReadShoppingListAsync(CancellationToken cancellationToken) =>
        db.Set<ShoppingItem>()
            .Where(item => item.DoneAt == null)
            .OrderBy(item => item.CreatedAt)
            .Select(item => new ShoppingItemView(item.SupplyId, item.SupplierId, item.Quantity))
            .ToListAsync(cancellationToken);

    private async Task<ILookup<Guid, SuppliedItem>> ReadSuppliedAsync(CancellationToken cancellationToken) => (await (
        from link in db.Set<SupplierSupply>()
        join supply in db.Set<Supply>() on link.SupplyId equals supply.Id
        where supply.Active
        orderby supply.Name
        select new { link.SupplierId, link.SupplyId, link.LastPrice }).ToListAsync(cancellationToken))
        .ToLookup(link => link.SupplierId, link => new SuppliedItem(link.SupplyId, link.LastPrice));

    private async Task<List<ProductServings>> ReadServingsAsync(StockSnapshot stock, CancellationToken cancellationToken)
    {
        var products = await db.Set<Product>().Where(product => product.Active).Select(product => product.Id).ToListAsync(cancellationToken);
        var usual = (await (
            from link in db.Set<ProductOptionGroup>()
            join optionGroup in db.Set<OptionGroup>() on link.OptionGroupId equals optionGroup.Id
            join option in db.Set<OptionItem>() on optionGroup.Id equals option.OptionGroupId
            where optionGroup.Active && option.Active && option.IsDefault
            select new { link.ProductId, option.Id, optionGroup.Kind }).ToListAsync(cancellationToken))
            .ToLookup(option => option.ProductId, option => new ChosenOption(option.Id, option.Kind));
        return
        [
            .. from product in products
               let servings = StockRules.ServingsOf(stock.Recipes.UsageOf(product, usual[product]), stock.AvailableOf)
               where servings is not null
               select new ProductServings(product, servings.Count, servings.SupplyId),
        ];
    }
}
