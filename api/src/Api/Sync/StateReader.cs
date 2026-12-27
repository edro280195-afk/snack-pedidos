using System.Data;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Photos;

namespace SnackPedidos.Api.Sync;

/// <summary>
/// Lee el estado del negocio como una sola foto: todo pertenece al mismo instante, aunque alguien esté vendiendo.
/// </summary>
public sealed class StateReader(
    AppDbContext db, CurrentAccess access, PhotoStorage photos, CredentialService credentials, TimeProvider clock)
{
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
                return new TvState(clock.GetUtcNow(), business.Revision, new TvBusiness(business.Name, business.LogoKey), orders);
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
                business.LogoKey,
                business.Timezone,
                business.LateMinutes,
                business.ShowNamesOnTv,
                business.AllowCustomerAddons,
                business.PinEnabled,
                business.PlanStatus,
                photos.PublicFolder(business.Id)),
            await ReadPeopleAsync(business, cancellationToken),
            catalogChanged ? await ReadCatalogAsync(cancellationToken) : null,
            day is null ? null : await ReadDayAsync(day, seesMoney, cancellationToken),
            seesMoney ? await ReadLastDayAsync(cancellationToken) : null,
            await ReadOrdersAsync(day?.Id, since ?? -1, seesMoney, cancellationToken));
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
                    .Where(attendance => attendance.StaffMemberId == staff.Id && attendance.CheckOutAt == null)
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

    private async Task<CatalogView> ReadCatalogAsync(CancellationToken cancellationToken)
    {
        var categories = await db.Set<Category>()
            .Where(category => category.Active)
            .OrderBy(category => category.SortOrder).ThenBy(category => category.Name)
            .Select(category => new CategoryView(category.Id, category.Name, category.ArtKey))
            .ToListAsync(cancellationToken);
        var products = await (
            from product in db.Set<Product>().AsNoTracking()
            join photo in db.Set<Photo>() on product.PhotoId equals photo.Id into found
            from photo in found.DefaultIfEmpty()
            where product.Active
            orderby product.SortOrder, product.Name
            select new { Product = product, Color = photo == null ? null : photo.DominantColor }).ToListAsync(cancellationToken);
        var groups = await db.Set<OptionGroup>().AsNoTracking()
            .Where(group => group.Active)
            .OrderBy(group => group.Name)
            .ToListAsync(cancellationToken);
        var options = (await db.Set<OptionItem>().AsNoTracking()
            .Where(option => option.Active)
            .OrderBy(option => option.SortOrder).ThenBy(option => option.Name)
            .ToListAsync(cancellationToken)).ToLookup(option => option.OptionGroupId);
        var activeGroups = groups.Select(group => group.Id).ToHashSet();
        var links = (await db.Set<ProductOptionGroup>().AsNoTracking()
            .OrderBy(link => link.SortOrder)
            .ToListAsync(cancellationToken)).Where(link => activeGroups.Contains(link.OptionGroupId)).ToLookup(link => link.ProductId);

        return new CatalogView(
            categories,
            [
                .. products.Select(row => new ProductView(
                    row.Product.Id,
                    row.Product.CategoryId,
                    row.Product.Name,
                    row.Product.BasePrice,
                    row.Product.PhotoId,
                    row.Color,
                    row.Product.Available,
                    [.. links[row.Product.Id].Select(link => link.OptionGroupId)])),
            ],
            [
                .. groups.Select(group => new OptionGroupView(
                    group.Id,
                    group.Name,
                    group.Kind,
                    group.MinSelect,
                    group.MaxSelect,
                    [.. options[group.Id].Select(option => new OptionView(option.Id, option.Name, option.PriceDelta, option.IsDefault))])),
            ]);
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

    private async Task<ClosedDayView?> ReadLastDayAsync(CancellationToken cancellationToken)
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
        return new ClosedDayView(day.Id, day.LabelDate, day.Sequence, day.ClosedAt!.Value, day.LeftForNext ?? 0, totals);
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

        return
        [
            .. orders.Select(order => Show(
                new OrderTicket(order, items[order.Id].Select(item => new TicketItem(item, options[item.Id])), payments[order.Id]),
                seesMoney)),
        ];
    }

    private static OrderView Show(OrderTicket ticket, bool seesMoney)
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
            order.FirstDoneAt,
            order.ReadyAt,
            order.DeliveredAt,
            order.CancelledAt,
            order.CancelReason,
            [.. ticket.Items.Select(Show)],
            seesMoney ? ticket.Total : null,
            seesMoney ? ticket.Balance : null,
            seesMoney ? [.. ticket.Payments.Select(Show)] : null);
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
