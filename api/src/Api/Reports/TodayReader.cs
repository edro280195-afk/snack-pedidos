using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Supplies;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Reports;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Reports;

/// <summary>Cómo va el negocio en este momento.</summary>
public sealed class TodayReader(AppDbContext db, TimeProvider clock)
{
    public Task<TodayView> ReadAsync(CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token => new TodayView(
                await ReadDayAsync(token), await SupplyReader.ReadAlertsAsync(db, token), await ReadWorkingAsync(token)),
            cancellationToken);

    private async Task<TodayDay?> ReadDayAsync(CancellationToken cancellationToken)
    {
        // Abierto primero. Si no hay, el último que se cerró.
        var day = await db.Set<SalesDay>().AsNoTracking()
            .OrderBy(entity => entity.ClosedAt != null).ThenByDescending(entity => entity.OpenedAt)
            .FirstOrDefaultAsync(cancellationToken);
        if (day is null)
        {
            return null;
        }

        var orders = db.Set<CustomerOrder>().Where(order => order.SalesDayId == day.Id && order.Status != OrderStatus.Cancelled);
        var byStatus = await orders
            .GroupBy(order => order.Status)
            .Select(group => new { group.Key, Count = group.Count(), Pending = group.Sum(order => order.Balance > 0 ? order.Balance : 0) })
            .ToListAsync(cancellationToken);
        var sales = await (
            from item in db.Set<OrderItem>()
            join order in orders on item.OrderId equals order.Id
            where item.CancelledAt == null && (item.RequestState == RequestState.None || item.RequestState == RequestState.Accepted)
            select item.UnitPrice).SumAsync(cancellationToken);
        var collected = await db.Set<Payment>()
            .Where(payment => payment.SalesDayId == day.Id && payment.VoidedAt == null)
            .GroupBy(payment => payment.Method)
            .Select(group => new
            {
                group.Key,
                Total = group.Sum(payment => payment.Kind == PaymentKind.Payment ? payment.Amount : -payment.Amount),
            })
            .ToDictionaryAsync(entry => entry.Key, entry => entry.Total, cancellationToken);
        return new TodayDay(
            day.Id,
            day.LabelDate,
            day.Sequence,
            day.IsPractice,
            day.OpenedAt,
            await db.Set<StaffMember>().Where(staff => staff.Id == day.OpenedBy).Select(staff => staff.Name).SingleAsync(cancellationToken),
            day.ClosedAt,
            byStatus.Sum(entry => entry.Count),
            sales,
            new MoneyByMethod(
                collected.GetValueOrDefault(PaymentMethod.Cash),
                collected.GetValueOrDefault(PaymentMethod.Card),
                collected.GetValueOrDefault(PaymentMethod.Transfer)),
            byStatus.Sum(entry => entry.Pending),
            byStatus.Where(entry => entry.Key == OrderStatus.Open).Sum(entry => entry.Count),
            byStatus.Where(entry => entry.Key == OrderStatus.Ready).Sum(entry => entry.Count));
    }

    private Task<List<PersonWorking>> ReadWorkingAsync(CancellationToken cancellationToken)
    {
        var oldest = clock.GetUtcNow() - AttendanceRules.LongestShift;
        return (
            from attendance in db.Set<Attendance>()
            join staff in db.Set<StaffMember>() on attendance.StaffMemberId equals staff.Id
            where attendance.CheckOutAt == null && attendance.RemovedAt == null && !attendance.MissingCheckOut && attendance.CheckInAt > oldest
            orderby attendance.CheckInAt
            select new PersonWorking(staff.Id, staff.Name, staff.Color, staff.Role, attendance.CheckInAt)).ToListAsync(cancellationToken);
    }
}
