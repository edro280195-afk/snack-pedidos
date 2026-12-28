using System.Globalization;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Administration;

/// <summary>Los cortes guardados del negocio activo.</summary>
public sealed class ClosingReader(AppDbContext db)
{
    public Task<ClosingMonth> ReadMonthAsync(DateOnly? month, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                var days = db.Set<SalesDay>().AsNoTracking();
                var closed = days.Where(day => day.ClosedAt != null);
                var latest = month ?? await closed.MaxAsync(day => (DateOnly?)day.LabelDate, token);
                var open = await SummarizeAsync(days.Where(day => day.ClosedAt == null), token);
                if (latest is not { } date)
                {
                    return new ClosingMonth(open.SingleOrDefault(), null, null, null, []);
                }

                var first = new DateOnly(date.Year, date.Month, 1);
                var next = first.AddMonths(1);
                return new ClosingMonth(
                    open.SingleOrDefault(),
                    Name(first),
                    Name(await closed.Where(day => day.LabelDate < first).MaxAsync(day => (DateOnly?)day.LabelDate, token)),
                    Name(await closed.Where(day => day.LabelDate >= next).MinAsync(day => (DateOnly?)day.LabelDate, token)),
                    await SummarizeAsync(closed.Where(day => day.LabelDate >= first && day.LabelDate < next), token));
            },
            cancellationToken);

    public Task<ClosingDetail?> ReadAsync(Guid id, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                var day = await db.Set<SalesDay>().AsNoTracking().SingleOrDefaultAsync(entity => entity.Id == id, token);
                return day is null ? null : await ReadDetailAsync(day, token);
            },
            cancellationToken);

    private async Task<List<ClosingSummary>> SummarizeAsync(IQueryable<SalesDay> days, CancellationToken cancellationToken)
    {
        var rows = await (
            from day in days
            join opener in db.Set<StaffMember>() on day.OpenedBy equals opener.Id
            join closer in db.Set<StaffMember>() on day.ClosedBy equals closer.Id into closers
            from closer in closers.DefaultIfEmpty()
            orderby day.LabelDate descending, day.Sequence descending
            select new { Day = day, OpenedBy = opener.Name, ClosedBy = closer == null ? null : closer.Name })
            .ToListAsync(cancellationToken);
        var ids = rows.Select(row => row.Day.Id).ToList();
        var collected = await db.Set<Payment>()
            .Where(payment => ids.Contains(payment.SalesDayId) && payment.VoidedAt == null)
            .GroupBy(payment => payment.SalesDayId)
            .Select(group => new
            {
                group.Key,
                Total = group.Sum(payment => payment.Kind == PaymentKind.Payment ? payment.Amount : -payment.Amount),
            })
            .ToDictionaryAsync(entry => entry.Key, entry => entry.Total, cancellationToken);
        return
        [
            .. rows.Select(row => new ClosingSummary(
                row.Day.Id,
                row.Day.LabelDate,
                row.Day.Sequence,
                row.Day.IsPractice,
                row.Day.OpenedAt,
                row.OpenedBy,
                row.Day.ClosedAt,
                row.ClosedBy,
                collected.GetValueOrDefault(row.Day.Id),
                row.Day.ClosedAt is null
                    ? null
                    : row.Day.CountedCash + row.Day.CountedCard + row.Day.CountedTransfer
                        - row.Day.ExpectedCash - row.Day.ExpectedCard - row.Day.ExpectedTransfer)),
        ];
    }

    private async Task<ClosingDetail> ReadDetailAsync(SalesDay day, CancellationToken cancellationToken)
    {
        var people = await db.Set<StaffMember>().ToDictionaryAsync(staff => staff.Id, staff => staff.Name, cancellationToken);
        var devices = await db.Set<Device>().ToDictionaryAsync(device => device.Id, device => device.Name, cancellationToken);
        var counts = await db.Set<CashCount>().AsNoTracking()
            .Where(count => count.SalesDayId == day.Id)
            .OrderByDescending(count => count.Denomination)
            .ToListAsync(cancellationToken);
        var movements = await db.Set<CashMovement>().AsNoTracking()
            .Where(movement => movement.SalesDayId == day.Id)
            .OrderBy(movement => movement.CreatedAt).ThenBy(movement => movement.Id)
            .ToListAsync(cancellationToken);
        var payments = await (
            from payment in db.Set<Payment>()
            join order in db.Set<CustomerOrder>() on payment.OrderId equals order.Id
            join orderDay in db.Set<SalesDay>() on order.SalesDayId equals orderDay.Id
            where payment.SalesDayId == day.Id
            orderby payment.CreatedAt, payment.Id
            select new { Payment = payment, order.Folio, order.FolioLetter, order.CustomerName, OrderDayId = orderDay.Id, orderDay.LabelDate })
            .AsNoTracking()
            .ToListAsync(cancellationToken);
        var prices = await (
            from item in db.Set<OrderItem>()
            join order in db.Set<CustomerOrder>() on item.OrderId equals order.Id
            where order.SalesDayId == day.Id && order.Status != OrderStatus.Cancelled && item.CancelledAt == null && item.MenuPrice != null
            orderby item.CreatedAt, item.Id
            select new
            {
                Item = item,
                order.Folio,
                order.FolioLetter,
                order.CustomerName,
                order.CreatedBy,
                Added = db.Set<OrderEvent>()
                    .Where(entry => entry.OrderId == order.Id && entry.CreatedAt == item.CreatedAt)
                    .OrderBy(entry => entry.Id)
                    .Select(entry => new { entry.StaffMemberId, entry.DeviceId })
                    .FirstOrDefault(),
            })
            .AsNoTracking()
            .ToListAsync(cancellationToken);
        var valid = payments.Select(row => row.Payment).Where(payment => payment.VoidedAt is null).ToList();

        return new ClosingDetail(
            day.Id,
            day.LabelDate,
            day.Sequence,
            day.IsPractice,
            new ClosingMoment(day.OpenedAt, people[day.OpenedBy], devices[day.OpenedDeviceId], day.OpenedSignedIn),
            day.OpeningCash,
            day is { ClosedAt: { } closedAt, ClosedBy: { } closedBy, ClosedDeviceId: { } closedDevice }
                ? new ClosingMoment(closedAt, people[closedBy], devices[closedDevice], day.ClosedSignedIn == true)
                : null,
            day.ClosedAt is null ? null : ReadResult(day),
            [
                .. counts
                    .GroupBy(count => (count.Kind, count.Attempt))
                    .OrderBy(group => group.Key.Kind).ThenBy(group => group.Key.Attempt)
                    .Select(group => new ClosingCount(
                        group.Key.Kind,
                        group.Key.Attempt,
                        group.Sum(count => count.Denomination * count.Quantity),
                        [.. group.Where(count => count.Quantity > 0).Select(count => new ClosingCountLine(count.Denomination, count.Quantity))])),
            ],
            [
                .. movements.Select(movement => new ClosingMovement(
                    movement.Id,
                    movement.Kind,
                    movement.Reason,
                    movement.Amount,
                    people[movement.StaffMemberId],
                    devices[movement.DeviceId],
                    movement.SignedIn,
                    movement.CreatedAt)),
            ],
            Collect(valid, payment => payment.StaffMemberId, people),
            Collect(valid, payment => payment.DeviceId, devices),
            [
                .. payments.Select(row => new ClosingPayment(
                    row.Payment.Id,
                    row.Folio,
                    row.FolioLetter,
                    row.OrderDayId == day.Id ? null : row.LabelDate,
                    row.CustomerName,
                    row.Payment.Kind,
                    row.Payment.Method,
                    row.Payment.Amount,
                    row.Payment.Tendered,
                    row.Payment.ChangeGiven,
                    people[row.Payment.StaffMemberId],
                    devices[row.Payment.DeviceId],
                    row.Payment.SignedIn,
                    row.Payment.VoidedAt,
                    row.Payment.CreatedAt)),
            ],
            [
                .. prices.Select(row => new ClosingPrice(
                    row.Item.Id,
                    row.Folio,
                    row.FolioLetter,
                    row.CustomerName,
                    row.Item.ProductName,
                    row.Item.UnitPrice,
                    row.Item.MenuPrice!.Value,
                    people[row.Added?.StaffMemberId ?? row.CreatedBy],
                    row.Added?.DeviceId is { } deviceId ? devices[deviceId] : null,
                    row.Item.CreatedAt)),
            ]);
    }

    private static ClosingResult ReadResult(SalesDay day) => new(
        [
            new ClosingMethod(PaymentMethod.Cash, day.ExpectedCash ?? 0, day.CountedCash ?? 0),
            new ClosingMethod(PaymentMethod.Card, day.ExpectedCard ?? 0, day.CountedCard ?? 0),
            new ClosingMethod(PaymentMethod.Transfer, day.ExpectedTransfer ?? 0, day.CountedTransfer ?? 0),
        ],
        day.DifferenceReason,
        day.LeftForNext ?? 0);

    private static List<CollectedBy> Collect(
        IReadOnlyCollection<Payment> payments, Func<Payment, Guid> key, Dictionary<Guid, string> names) =>
    [
        .. payments.GroupBy(key)
            .Select(group => new CollectedBy(
                group.Key,
                names[group.Key],
                group.Count(payment => payment.Kind == PaymentKind.Payment),
                Net(group, PaymentMethod.Cash),
                Net(group, PaymentMethod.Card),
                Net(group, PaymentMethod.Transfer),
                group.Where(payment => payment.Kind == PaymentKind.Refund).Sum(payment => payment.Amount)))
            .OrderByDescending(entry => entry.Cash + entry.Card + entry.Transfer).ThenBy(entry => entry.Name, StringComparer.CurrentCulture),
    ];

    private static decimal Net(IEnumerable<Payment> payments, PaymentMethod method) =>
        payments.Where(payment => payment.Method == method)
            .Sum(payment => payment.Kind == PaymentKind.Payment ? payment.Amount : -payment.Amount);

    private static string? Name(DateOnly? date) => date?.ToString(ClosingEndpoints.MonthFormat, CultureInfo.InvariantCulture);
}
