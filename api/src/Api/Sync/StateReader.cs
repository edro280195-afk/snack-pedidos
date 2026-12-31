using System.Data;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Schedules;
using SnackPedidos.Api.Supplies;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Photos;

namespace SnackPedidos.Api.Sync;

/// <summary>
/// Lee el estado del negocio como una sola foto: todo pertenece al mismo instante, aunque alguien esté vendiendo.
/// </summary>
public sealed class StateReader(
    AppDbContext db,
    CurrentAccess access,
    PhotoStorage photos,
    CredentialService credentials,
    OpeningHoursService hours,
    PlanTerms terms,
    TimeProvider clock)
{
    /// <summary>Alcanza para verse nítido en una tele 4K.</summary>
    private const int LogoSize = 320;

    public Task<PingResponse> PingAsync(CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token => new PingResponse(
                clock.GetUtcNow(),
                await db.Set<Business>().Select(business => business.Revision).SingleAsync(token),
                await db.Set<Device>()
                    .Where(device => device.Role == DeviceRole.Kitchen && device.RevokedAt == null)
                    .MaxAsync(device => device.LastSeenAt ?? (DateTimeOffset?)device.CreatedAt, token),
                await ReadOtherCountersAsync(token)),
            cancellationToken);

    /// <param name="since">Revisión que ya tiene el equipo. Vacío para mandar todo.</param>
    /// <returns>Nulo si el equipo dice tener una revisión que todavía no existe.</returns>
    public Task<DeviceState?> ReadAsync(long? since, CancellationToken cancellationToken) =>
        db.InTransactionAsync(IsolationLevel.RepeatableRead, token => ReadStateAsync(since, token), cancellationToken);

    public Task<TvState> ReadTvAsync(CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            IsolationLevel.RepeatableRead,
            async token =>
            {
                var business = await db.Set<Business>().AsNoTracking().SingleAsync(token);
                var orders = await db.Set<CustomerOrder>()
                    .Where(order => order.Status == OrderStatus.Open || order.Status == OrderStatus.Ready)
                    .OrderBy(order => order.CreatedAt).ThenBy(order => order.Folio)
                    .Select(order => new TvOrder(
                        order.Id,
                        order.Folio,
                        order.FolioLetter,
                        business.ShowNamesOnTv ? order.CustomerName : null,
                        order.Status,
                        order.CreatedAt,
                        order.ReadyAt))
                    .ToListAsync(token);
                var logoUrl = business.LogoId is { } logoId ? photos.PublicUrl(business.Id, logoId, LogoSize) : null;
                var opening = (await hours.ReadUpcomingAsync(new StoreClock(business.Timezone), token)).FirstOrDefault();
                return new TvState(
                    clock.GetUtcNow(), business.Revision, new TvBusiness(business.Name, logoUrl, business.Timezone, opening), orders);
            },
            cancellationToken);

    private async Task<IReadOnlyList<CounterSignal>> ReadOtherCountersAsync(CancellationToken cancellationToken)
    {
        var current = access.RequiredDevice;
        return current.Role != DeviceRole.Counter
            ? []
            : await db.Set<Device>()
                .Where(device => device.Role == DeviceRole.Counter && device.RevokedAt == null && device.Id != current.Id)
                .OrderBy(device => device.CreatedAt)
                .Select(device => new CounterSignal(device.Id, device.Name, device.LastSeenAt ?? device.CreatedAt))
                .ToListAsync(cancellationToken);
    }

    private async Task<DeviceState?> ReadStateAsync(long? since, CancellationToken cancellationToken)
    {
        var business = await db.Set<Business>().AsNoTracking().SingleAsync(cancellationToken);
        if (since > business.Revision)
        {
            return null;
        }

        // El dinero solo se ve donde se cobra.
        var seesMoney = access.RequiredDevice.Role == DeviceRole.Counter;
        var day = await db.Set<SalesDay>().AsNoTracking().SingleOrDefaultAsync(entity => entity.ClosedAt == null, cancellationToken);
        var catalogChanged = since is null || business.CatalogRevision > since;
        return new DeviceState(
            clock.GetUtcNow(),
            business.Revision,
            new BusinessView(
                business.Name,
                business.Slug,
                business.Timezone,
                business.LateMinutes,
                business.ShowNamesOnTv,
                business.AllowCustomerAddons,
                business.PinEnabled,
                PlanState.Of(business).StatusAt(clock.GetUtcNow(), terms),
                photos.PublicFolder(business.Id)),
            await ReadPeopleAsync(business, cancellationToken),
            catalogChanged ? await CatalogReader.ReadAsync(db, cancellationToken) : null,
            day is null ? null : await ReadDayAsync(day, seesMoney, cancellationToken),
            seesMoney ? await ReadLastDayAsync(business, cancellationToken) : null,
            await ReadOrdersAsync(day?.Id, since ?? -1, seesMoney, cancellationToken),
            await SupplyReader.ReadAlertsAsync(db, cancellationToken),
            seesMoney ? await ReadSuppliersAsync(cancellationToken) : [],
            seesMoney ? await ReadPendingPurchasesAsync(cancellationToken) : [],
            seesMoney ? await ReadPickupsAsync(cancellationToken) : []);
    }

    private async Task<List<PersonView>> ReadPeopleAsync(Business business, CancellationToken cancellationToken)
    {
        var people = await (
            from staff in db.Set<StaffMember>()
            join user in db.Set<AppUser>() on staff.UserId equals user.Id into users
            from user in users.DefaultIfEmpty()
            where staff.Active
            orderby staff.CreatedAt, staff.Id
            select new
            {
                staff.Id,
                staff.Name,
                staff.Color,
                staff.Role,
                staff.CanRunSalesDay,
                staff.PinHash,
                staff.UserId,
                PasswordChangedAt = user == null ? null : (DateTimeOffset?)user.PasswordChangedAt,
                CheckedInAt = db.Set<Attendance>()
                    .Where(attendance => attendance.StaffMemberId == staff.Id
                        && attendance.CheckOutAt == null
                        && !attendance.MissingCheckOut
                        && attendance.RemovedAt == null)
                    .Select(attendance => (DateTimeOffset?)attendance.CheckInAt)
                    .FirstOrDefault(),
            }).ToListAsync(cancellationToken);
        return
        [
            .. people.Select(person => new PersonView(
                person.Id,
                person.Name,
                person.Color,
                person.Role,
                person.PinHash is not null,
                RolePermissions.For(
                    person.Role, new CashierGrants(business.CashierCanRefund, business.CashierSeesDifference, person.CanRunSalesDay)),
                person.CheckedInAt,
                person.PinHash is null && person.UserId is null
                    ? null
                    : credentials.StampOf(person.PinHash, person.UserId, person.PasswordChangedAt))),
        ];
    }

    private async Task<DayView> ReadDayAsync(SalesDay day, bool seesMoney, CancellationToken cancellationToken)
    {
        var movements = seesMoney
            ? await db.Set<CashMovement>()
                .Where(movement => movement.SalesDayId == day.Id)
                .OrderBy(movement => movement.CreatedAt).ThenBy(movement => movement.Id)
                .Select(movement => new CashMovementView(
                    movement.Id, movement.Kind, movement.Reason, movement.Amount, movement.StaffMemberId, movement.CreatedAt))
                .ToListAsync(cancellationToken)
            : null;
        return new DayView(
            day.Id, day.LabelDate, day.Sequence, day.OpenedAt, day.OpenedBy, day.IsPractice, seesMoney ? day.OpeningCash : null, movements);
    }

    private Task<List<SupplierView>> ReadSuppliersAsync(CancellationToken cancellationToken) =>
        db.Set<Supplier>()
            .Where(supplier => supplier.Active)
            .OrderBy(supplier => supplier.Name).ThenBy(supplier => supplier.Id)
            .Select(supplier => new SupplierView(supplier.Id, supplier.Name, supplier.Kind))
            .ToListAsync(cancellationToken);

    private async Task<List<PendingPurchaseView>> ReadPendingPurchasesAsync(CancellationToken cancellationToken) =>
        (await PendingCash.ReadAsync(db, cancellationToken)).ConvertAll(pending => new PendingPurchaseView(
            pending.Movement.Id,
            pending.Movement.SupplierId,
            pending.Movement.Reason,
            pending.Left,
            pending.IsBought,
            pending.Movement.StaffMemberId,
            pending.Movement.CreatedAt));

    private async Task<List<PickupView>> ReadPickupsAsync(CancellationToken cancellationToken)
    {
        var pickups = await db.Set<PickupRequest>().AsNoTracking()
            .Where(pickup => pickup.Status == PickupStatus.Pending)
            .OrderBy(pickup => pickup.CreatedAt).ThenBy(pickup => pickup.Id)
            .ToListAsync(cancellationToken);
        if (pickups.Count == 0)
        {
            return [];
        }

        var hashes = pickups.ConvertAll(pickup => pickup.PhoneHash);
        var collected = await (
            from pickup in db.Set<PickupRequest>()
            join order in db.Set<CustomerOrder>() on pickup.Id equals order.Id
            where hashes.Contains(pickup.PhoneHash) && order.Status == OrderStatus.Delivered
            group pickup by pickup.PhoneHash into same
            select new { PhoneHash = same.Key, Count = same.Count() })
            .ToDictionaryAsync(same => same.PhoneHash, same => same.Count, cancellationToken);
        return pickups.ConvertAll(pickup => new PickupView(
            pickup.Id,
            pickup.CustomerName,
            pickup.Phone,
            collected.GetValueOrDefault(pickup.PhoneHash),
            pickup.Total,
            pickup.CreatedAt,
            pickup.ExpiresAt,
            pickup.PublicToken,
            [
                .. pickup.Items.Select(item => new PickupItemView(
                    item.Id,
                    item.ProductId,
                    item.CategoryId,
                    item.ProductName,
                    item.PhotoId,
                    item.UnitPrice,
                    [.. item.Options.Select(option => new ItemOptionView(option.OptionItemId, option.Name, option.Kind, option.PriceDelta))])),
            ]));
    }

    private async Task<ClosedDayView?> ReadLastDayAsync(Business business, CancellationToken cancellationToken)
    {
        var day = await db.Set<SalesDay>().AsNoTracking()
            .Where(entity => entity.ClosedAt != null)
            .OrderByDescending(entity => entity.LabelDate).ThenByDescending(entity => entity.Sequence)
            .FirstOrDefaultAsync(cancellationToken);
        if (day is null)
        {
            return null;
        }

        var totals = access.Can(Permission.SeeDifference)
            ? new ClosedDayTotals(
                day.ExpectedCash ?? 0,
                day.CountedCash ?? 0,
                day.ExpectedCard ?? 0,
                day.CountedCard ?? 0,
                day.ExpectedTransfer ?? 0,
                day.CountedTransfer ?? 0,
                day.DifferenceReason)
            : null;

        // El dinero de la práctica no existe: el primer día de verdad empieza contando la caja.
        var left = day.IsPractice && business.PracticeEndedAt is not null ? 0 : day.LeftForNext ?? 0;
        return new ClosedDayView(day.Id, day.LabelDate, day.Sequence, day.ClosedAt!.Value, left, totals);
    }

    /// <summary>
    /// Los pedidos del día, más los de otro día que todavía deben algo o que hoy recibieron o devolvieron dinero: sin
    /// ellos el mostrador no podría calcular el corte. A las demás pantallas solo les importa el día.
    /// </summary>
    private async Task<List<OrderView>> ReadOrdersAsync(Guid? dayId, long since, bool seesMoney, CancellationToken cancellationToken)
    {
        var orders = await db.Set<CustomerOrder>().AsNoTracking()
            .Where(order => order.Revision > since
                && (order.SalesDayId == dayId
                    || (seesMoney
                        && (order.Balance != 0
                            || db.Set<Payment>().Any(payment => payment.OrderId == order.Id && payment.SalesDayId == dayId)))))
            .OrderBy(order => order.CreatedAt).ThenBy(order => order.Folio)
            .ToListAsync(cancellationToken);
        if (orders.Count == 0)
        {
            return [];
        }

        var ids = orders.Select(order => order.Id).ToList();
        var items = (await db.Set<OrderItem>().AsNoTracking()
            .Where(item => ids.Contains(item.OrderId))
            .OrderBy(item => item.SortOrder)
            .ToListAsync(cancellationToken)).ToLookup(item => item.OrderId);
        var options = (await (
                from option in db.Set<OrderItemOption>()
                join item in db.Set<OrderItem>() on option.OrderItemId equals item.Id
                where ids.Contains(item.OrderId)
                orderby option.SortOrder
                select option)
            .AsNoTracking().ToListAsync(cancellationToken)).ToLookup(option => option.OrderItemId);
        var payments = (await db.Set<Payment>().AsNoTracking()
            .Where(payment => ids.Contains(payment.OrderId))
            .OrderBy(payment => payment.CreatedAt).ThenBy(payment => payment.Id)
            .ToListAsync(cancellationToken)).ToLookup(payment => payment.OrderId);

        var notNotified = seesMoney ? await ReadNotNotifiedAsync(ids, cancellationToken) : [];
        var phones = seesMoney
            ? await db.Set<PickupRequest>()
                .Where(pickup => ids.Contains(pickup.Id) && pickup.Phone != null)
                .ToDictionaryAsync(pickup => pickup.Id, pickup => pickup.Phone, cancellationToken)
            : [];

        return
        [
            .. orders.Select(order => Show(
                new OrderTicket(order, items[order.Id].Select(item => new TicketItem(item, options[item.Id])), payments[order.Id]),
                seesMoney,
                phones.GetValueOrDefault(order.Id),
                notNotified.Contains(order.Id))),
        ];
    }

    /// <summary>
    /// Pedidos listos a los que no les llegó ningún aviso. Mientras quede uno por intentar todavía no se sabe, y con que
    /// uno de sus celulares lo reciba es suficiente. Solo cuenta lo que se mandó desde la última vez que quedó listo.
    /// </summary>
    private async Task<HashSet<Guid>> ReadNotNotifiedAsync(List<Guid> orderIds, CancellationToken cancellationToken)
    {
        var notices = await (
            from notice in db.Set<Notice>()
            join order in db.Set<CustomerOrder>() on notice.OrderId equals order.Id
            where orderIds.Contains(notice.OrderId) && order.Status == OrderStatus.Ready
                && notice.SendAfter > order.ReadyAt && notice.Status != NoticeStatus.Cancelled
            select new { notice.OrderId, notice.Status }).ToListAsync(cancellationToken);
        return
        [
            .. notices.GroupBy(notice => notice.OrderId)
                .Where(order => order.All(notice => notice.Status == NoticeStatus.Failed))
                .Select(order => order.Key),
        ];
    }

    private static OrderView Show(OrderTicket ticket, bool seesMoney, string? phone, bool noticeFailed)
    {
        var order = ticket.Order;
        return new OrderView(
            order.Id,
            order.SalesDayId,
            order.Folio,
            order.FolioLetter,
            order.CustomerName,
            order.Status,
            seesMoney ? order.PublicToken : null,
            order.Revision,
            order.IsPractice,
            order.CreatedBy,
            order.CreatedAt,
            order.Source,
            order.PromisedAt,
            phone,
            order.FirstDoneAt,
            order.ReadyAt,
            order.DeliveredAt,
            order.CancelledAt,
            order.CancelReason,
            [.. ticket.Items.Select(Show)],
            seesMoney ? ticket.Total : null,
            seesMoney ? ticket.Balance : null,
            seesMoney ? [.. ticket.Payments.Select(Show)] : null,
            noticeFailed);
    }

    private static OrderItemView Show(TicketItem line)
    {
        var item = line.Item;
        return new OrderItemView(
            item.Id,
            item.ProductId,
            item.CategoryId,
            item.ProductName,
            item.PhotoId,
            item.UnitPrice,
            item.Source,
            item.AddedLater,
            item.RequestState,
            item.RejectReason,
            item.CreatedAt,
            item.ChangedAt,
            item.PreviousSummary,
            item.DoneAt,
            item.DoneChangedAt,
            item.CancelledAt,
            item.CancelReason,
            item.CancelSeenAt,
            [.. line.Options.Select(option => new ItemOptionView(option.OptionItemId, option.Name, option.Kind, option.PriceDelta))]);
    }

    private static PaymentView Show(Payment payment) => new(
        payment.Id,
        payment.SalesDayId,
        payment.Kind,
        payment.Method,
        payment.Amount,
        payment.Tendered,
        payment.ChangeGiven,
        payment.VerifiedAt,
        payment.VoidedAt,
        payment.StaffMemberId,
        payment.CreatedAt);
}
