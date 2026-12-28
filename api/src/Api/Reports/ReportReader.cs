using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Reports;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Domain.Sync;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Reports;

/// <summary>Junta lo que pasó en unos días de venta del negocio activo. Lo de práctica nunca entra.</summary>
public sealed class ReportReader(AppDbContext db, CurrentAccess access, TimeProvider clock)
{
    private static readonly string[] CancelEvents = ["order.cancel", "item.cancel"];

    /// <summary>Con el reloj del negocio, para las horas de los archivos.</summary>
    public StoreClock StoreClock { get; } = new(access.RequiredBusiness.Timezone);

    /// <param name="from">Vacío para el día de venta más reciente.</param>
    public Task<ReportView> ReadAsync(DateOnly? from, DateOnly? to, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                var business = await db.Set<Business>().AsNoTracking().SingleAsync(token);
                var labels = db.Set<SalesDay>().Where(day => !day.IsPractice).Select(day => (DateOnly?)day.LabelDate);
                var latest = await labels.MaxAsync(token) ?? StoreClock.DateOf(clock.GetUtcNow());
                var start = from ?? to ?? latest;
                var end = to ?? start;
                var data = await ReadDataAsync(business, start, end, token);
                var orderIds = OrdersBetween(start, end).Select(order => order.Id);
                var notices = await db.Set<Notice>()
                    .Where(notice => orderIds.Contains(notice.OrderId))
                    .GroupBy(notice => notice.Status)
                    .Select(group => new { group.Key, Count = group.Count() })
                    .ToDictionaryAsync(entry => entry.Key, entry => entry.Count, token);
                return new ReportView(
                    start,
                    end,
                    latest,
                    await labels.MinAsync(token),
                    business is { TrialStartedAt: { } trialStart, TrialEndsAt: { } trialEnd }
                        ? new ReportPeriod(StoreClock.DateOf(trialStart), StoreClock.DateOf(trialEnd.AddMinutes(-1)))
                        : null,
                    business.PracticeEndedAt is null,
                    ReportCalculator.Calculate(data, StoreClock),
                    notices.GetValueOrDefault(NoticeStatus.Sent),
                    notices.GetValueOrDefault(NoticeStatus.Failed));
            },
            cancellationToken);

    /// <summary>Cada pedido, para el archivo que lleva uno por renglón.</summary>
    public Task<ReportData> ReadDataAsync(DateOnly from, DateOnly to, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token => await ReadDataAsync(await db.Set<Business>().AsNoTracking().SingleAsync(token), from, to, token), cancellationToken);

    private IQueryable<SalesDay> DaysBetween(DateOnly from, DateOnly to) =>
        db.Set<SalesDay>().Where(day => !day.IsPractice && day.LabelDate >= from && day.LabelDate <= to);

    private IQueryable<CustomerOrder> OrdersBetween(DateOnly from, DateOnly to) =>
        from order in db.Set<CustomerOrder>()
        join day in DaysBetween(@from, to) on order.SalesDayId equals day.Id
        select order;

    private async Task<ReportData> ReadDataAsync(Business business, DateOnly from, DateOnly to, CancellationToken cancellationToken)
    {
        var staff = db.Set<StaffMember>();
        var days = await (
            from day in DaysBetween(@from, to)
            join opener in staff on day.OpenedBy equals opener.Id
            join closer in staff on day.ClosedBy equals closer.Id into closers
            from closer in closers.DefaultIfEmpty()
            select new ReportedDay(
                day.Id,
                day.LabelDate,
                day.Sequence,
                day.OpenedAt,
                opener.Name,
                day.ClosedAt,
                closer.Name,
                day.ExpectedCash + day.ExpectedCard + day.ExpectedTransfer,
                day.CountedCash + day.CountedCard + day.CountedTransfer,
                day.DifferenceReason)).ToListAsync(cancellationToken);
        var orders = OrdersBetween(from, to);
        return new ReportData(
            days,
            await orders
                .Select(order => new ReportedOrder(
                    order.Id,
                    order.SalesDayId,
                    order.Folio,
                    order.FolioLetter,
                    order.CustomerName,
                    order.Status,
                    order.CancelReason,
                    order.CreatedAt,
                    order.ReadyAt,
                    order.DeliveredAt,
                    order.CancelledAt))
                .ToListAsync(cancellationToken),
            await (
                from item in db.Set<OrderItem>()
                join order in orders on item.OrderId equals order.Id
                select new ReportedItem(
                    item.OrderId,
                    item.ProductId,
                    item.ProductName,
                    item.UnitPrice,
                    item.AddedLater,
                    item.RequestState,
                    item.DoneAt,
                    item.CancelledAt,
                    item.CancelReason)).ToListAsync(cancellationToken),
            await (
                from payment in db.Set<Payment>()
                join day in DaysBetween(@from, to) on payment.SalesDayId equals day.Id
                where payment.VoidedAt == null
                select new ReportedPayment(day.Id, payment.Kind, payment.Method, payment.Amount)).ToListAsync(cancellationToken),
            await (
                from movement in db.Set<CashMovement>()
                join day in DaysBetween(@from, to) on movement.SalesDayId equals day.Id
                select new ReportedMovement(day.Id, movement.Kind, movement.Reason, movement.Amount)).ToListAsync(cancellationToken),
            await (
                from entry in db.Set<OrderEvent>()
                join order in orders on entry.OrderId equals order.Id
                where CancelEvents.Contains(entry.Type)
                join person in staff on entry.StaffMemberId equals person.Id into people
                from person in people.DefaultIfEmpty()
                select new ReportedCancel(entry.OrderId, entry.CreatedAt, person.Name)).ToListAsync(cancellationToken),
            await ReadStockAsync(days, cancellationToken),
            await ReadAttendancesAsync(business, from, to, cancellationToken),
            await ReadOutagesAsync(days, cancellationToken));
    }

    /// <summary>
    /// De que se abrió la caja hasta que se volvió a abrir: lo que se cuenta al cerrar o a la mañana siguiente todavía
    /// habla de esos días.
    /// </summary>
    private async Task<(DateTimeOffset Start, DateTimeOffset End)?> FindWindowAsync(List<ReportedDay> days, CancellationToken cancellationToken)
    {
        if (days.Count == 0)
        {
            return null;
        }

        var last = days.Max(day => day.OpenedAt);
        var next = await db.Set<SalesDay>().Where(day => day.OpenedAt > last).MinAsync(day => (DateTimeOffset?)day.OpenedAt, cancellationToken);
        return (days.Min(day => day.OpenedAt), next ?? clock.GetUtcNow());
    }

    private async Task<List<ReportedStock>> ReadStockAsync(List<ReportedDay> days, CancellationToken cancellationToken)
    {
        if (await FindWindowAsync(days, cancellationToken) is not var (start, end))
        {
            return [];
        }

        var movements = db.Set<StockMovement>();
        return await (
            from movement in movements
            join supply in db.Set<Supply>() on movement.SupplyId equals supply.Id
            where movement.CreatedAt >= start && movement.CreatedAt < end && movement.Kind != StockMovementKind.Purchase
            select new ReportedStock(
                supply.Id,
                supply.Name,
                supply.Unit,
                movement.Kind,
                movement.Quantity,
                movement.Kind == StockMovementKind.Count
                    && !movements.Any(other => other.SupplyId == movement.SupplyId && other.CreatedAt < movement.CreatedAt)))
            .ToListAsync(cancellationToken);
    }

    /// <summary>Por la fecha de entrada, desde el día en que se empezó de verdad. Las quitadas no cuentan.</summary>
    private async Task<List<ReportedAttendance>> ReadAttendancesAsync(
        Business business, DateOnly from, DateOnly to, CancellationToken cancellationToken)
    {
        if (business.PracticeEndedAt is not { } started)
        {
            return [];
        }

        var firstDate = StoreClock.DateOf(started);
        var start = StoreClock.At(from < firstDate ? firstDate : from, TimeOnly.MinValue);
        var end = StoreClock.At(to.AddDays(1), TimeOnly.MinValue);
        return await (
            from attendance in db.Set<Attendance>()
            join person in db.Set<StaffMember>() on attendance.StaffMemberId equals person.Id
            where attendance.RemovedAt == null && attendance.CheckInAt >= start && attendance.CheckInAt < end
            select new ReportedAttendance(person.Id, person.Name, attendance.CheckInAt, attendance.CheckOutAt)).ToListAsync(cancellationToken);
    }

    private async Task<List<ReportedOutage>> ReadOutagesAsync(List<ReportedDay> days, CancellationToken cancellationToken)
    {
        if (await FindWindowAsync(days, cancellationToken) is not var (start, end))
        {
            return [];
        }

        var outages = await (
            from outage in db.Set<ConnectivityEvent>()
            join device in db.Set<Device>() on outage.DeviceId equals device.Id
            where device.Role == DeviceRole.Counter && outage.CameBackAt > start && outage.WentOfflineAt < end
            select new { outage.WentOfflineAt, outage.CameBackAt }).ToListAsync(cancellationToken);
        return
        [
            .. outages.Select(outage => new ReportedOutage(
                outage.WentOfflineAt < start ? start : outage.WentOfflineAt, outage.CameBackAt > end ? end : outage.CameBackAt)),
        ];
    }
}
