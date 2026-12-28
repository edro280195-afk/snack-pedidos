using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Domain.Supplies;

namespace SnackPedidos.Domain.Reports;

/// <summary>Las cuentas de los reportes, sin base de datos de por medio: se comprueban contra un cálculo a mano.</summary>
public static class ReportCalculator
{
    public static Report Calculate(ReportData data, StoreClock clock)
    {
        var orders = data.Orders.Where(order => order.Status != OrderStatus.Cancelled).ToDictionary(order => order.Id);
        var sold = data.Items.Where(item => orders.ContainsKey(item.OrderId) && Counts(item)).ToList();
        var added = sold.Where(item => item.AddedLater).ToList();
        var byReason = new CancelTally();
        var byPerson = new CancelTally();
        TallyCancels(data, byReason, byPerson);

        return new Report(
            orders.Count,
            sold.Sum(item => item.UnitPrice),
            added.Count,
            added.Sum(item => item.UnitPrice),
            FindTypicalWait(orders.Values),
            Collect(data.Payments),
            ReadDays(data, orders, sold),
            [
                .. orders.Values.GroupBy(order => clock.TimeOf(order.CreatedAt).Hour)
                    .OrderBy(group => group.Key)
                    .Select(group => new ReportHour(group.Key, group.Count())),
            ],
            [
                // El nombre pudo cambiar a medio mes: se muestra el que se vendió más.
                .. sold.GroupBy(item => item.ProductId)
                    .Select(group => new ReportProduct(
                        group.Key,
                        group.GroupBy(item => item.ProductName).OrderByDescending(names => names.Count()).ThenBy(names => names.Key, StringComparer.Ordinal).First().Key,
                        group.Count(),
                        group.Sum(item => item.UnitPrice)))
                    .OrderByDescending(product => product.Units).ThenByDescending(product => product.Sales).ThenBy(product => product.Name, StringComparer.Ordinal),
            ],
            [
                .. data.Movements.GroupBy(movement => (movement.Kind, movement.Reason))
                    .Select(group => new ReportMovement(group.Key.Kind, group.Key.Reason, group.Count(), group.Sum(movement => movement.Amount)))
                    .OrderBy(movement => movement.Kind).ThenByDescending(movement => movement.Amount).ThenBy(movement => movement.Reason, StringComparer.Ordinal),
            ],
            byReason.ToList(),
            byPerson.ToList(),
            ReadSupplies(data.Stock),
            ReadStaff(data.Attendances),
            (int)Math.Round(data.Outages.Sum(outage => (outage.End - outage.Start).TotalMinutes), MidpointRounding.AwayFromZero));
    }

    /// <summary>Lo que pidió el cliente solo cuenta si alguien lo aceptó.</summary>
    public static bool Counts(ReportedItem item) =>
        item.CancelledAt is null && item.RequestState is RequestState.None or RequestState.Accepted;

    /// <summary>Minutos desde que se pidió hasta que estuvo listo, con un decimal.</summary>
    public static decimal? WaitOf(ReportedOrder order) =>
        order.ReadyAt is { } ready ? Math.Round((decimal)(ready - order.CreatedAt).TotalMinutes, 1, MidpointRounding.AwayFromZero) : null;

    private static decimal? FindTypicalWait(IEnumerable<ReportedOrder> orders)
    {
        var waits = orders.Where(order => order.ReadyAt is not null)
            .Select(order => (decimal)(order.ReadyAt!.Value - order.CreatedAt).TotalMinutes)
            .Order()
            .ToList();
        if (waits.Count == 0)
        {
            return null;
        }

        var middle = waits.Count / 2;
        var median = waits.Count % 2 == 1 ? waits[middle] : (waits[middle - 1] + waits[middle]) / 2;
        return Math.Round(median, 1, MidpointRounding.AwayFromZero);
    }

    private static MoneyByMethod Collect(IEnumerable<ReportedPayment> payments)
    {
        var totals = payments.ToLookup(
            payment => payment.Method, payment => payment.Kind == PaymentKind.Payment ? payment.Amount : -payment.Amount);
        return new MoneyByMethod(totals[PaymentMethod.Cash].Sum(), totals[PaymentMethod.Card].Sum(), totals[PaymentMethod.Transfer].Sum());
    }

    private static List<ReportDay> ReadDays(ReportData data, Dictionary<Guid, ReportedOrder> orders, List<ReportedItem> sold)
    {
        var counts = orders.Values.CountBy(order => order.DayId).ToDictionary();
        var sales = sold.ToLookup(item => orders[item.OrderId].DayId, item => item.UnitPrice);
        var payments = data.Payments.ToLookup(payment => payment.DayId);
        return
        [
            .. data.Days.OrderBy(day => day.LabelDate).ThenBy(day => day.Sequence).Select(day => new ReportDay(
                day.Id,
                day.LabelDate,
                day.Sequence,
                day.OpenedAt,
                day.OpenedBy,
                day.ClosedAt,
                day.ClosedBy,
                counts.GetValueOrDefault(day.Id),
                sales[day.Id].Sum(),
                Collect(payments[day.Id]),
                day.Expected,
                day.Counted,
                day.DifferenceReason)),
        ];
    }

    private static void TallyCancels(ReportData data, CancelTally byReason, CancelTally byPerson)
    {
        var people = data.Cancels.ToLookup(cancel => (cancel.OrderId, cancel.At), cancel => cancel.Person);
        var items = data.Items.ToLookup(item => item.OrderId);
        foreach (var order in data.Orders)
        {
            var isCancelled = order.Status == OrderStatus.Cancelled;
            foreach (var item in items[order.Id].Where(item => item.CancelledAt is not null))
            {
                // Al quitar el último producto, el pedido se cancela solo por ese mismo motivo.
                var closesOrder = isCancelled && order.CancelReason is null && item.CancelledAt == order.CancelledAt;
                byReason.Add(item.CancelReason, item, closesOrder);
                byPerson.Add(PersonAt(item.CancelledAt!.Value), item, closesOrder);
            }

            if (isCancelled && order.CancelReason is not null)
            {
                var left = items[order.Id].Where(Counts).ToList();
                var person = PersonAt(order.CancelledAt ?? order.CreatedAt);
                byReason.AddOrder(order.CancelReason, left);
                byPerson.AddOrder(person, left);
            }

            string? PersonAt(DateTimeOffset at) => people[(order.Id, at)].FirstOrDefault();
        }
    }

    private static List<ReportSupply> ReadSupplies(IReadOnlyList<ReportedStock> stock) =>
    [
        .. stock.GroupBy(movement => movement.SupplyId)
            .Select(group =>
            {
                var used = -group
                    .Where(movement => movement.Kind is StockMovementKind.Use or StockMovementKind.UndoUse or StockMovementKind.Waste)
                    .Sum(movement => movement.Quantity);
                var counts = group.Where(movement => movement is { Kind: StockMovementKind.Count, IsFirstCount: false }).ToList();

                // Encontrar menos de lo calculado quiere decir que se gastó más.
                return new ReportSupply(
                    group.Key, group.First().Name, group.First().Unit, used, counts.Count == 0 ? null : used - counts.Sum(count => count.Quantity));
            })
            .Where(supply => supply.Used != 0 || supply.Counted is not null)
            .OrderBy(supply => supply.Name, StringComparer.Ordinal),
    ];

    private static List<ReportPerson> ReadStaff(IReadOnlyList<ReportedAttendance> attendances) =>
    [
        .. attendances.GroupBy(attendance => attendance.StaffMemberId)
            .Select(group => new ReportPerson(
                group.Key,
                group.First().Name,
                group.Count(attendance => attendance.CheckOutAt is not null),
                group.Sum(attendance => attendance.CheckOutAt is { } left ? AttendanceRules.WorkedMinutes(attendance.CheckInAt, left) : 0),
                group.Count(attendance => attendance.CheckOutAt is null)))
            .OrderByDescending(person => person.Minutes).ThenBy(person => person.Name, StringComparer.Ordinal),
    ];

    private sealed class CancelTally
    {
        private readonly Dictionary<string, ReportCancel> _lines = [];

        public void Add(string? name, ReportedItem item, bool closesOrder) => Add(name, closesOrder ? 1 : 0, [item]);

        public void AddOrder(string? name, IReadOnlyCollection<ReportedItem> items) => Add(name, 1, items);

        public List<ReportCancel> ToList() =>
        [
            .. _lines.Values.OrderByDescending(line => line.Items).ThenByDescending(line => line.Orders).ThenBy(line => line.Name, StringComparer.Ordinal),
        ];

        private void Add(string? name, int orders, IReadOnlyCollection<ReportedItem> items)
        {
            var key = name?.Trim() ?? string.Empty;
            var line = _lines.GetValueOrDefault(key) ?? new ReportCancel(key.Length == 0 ? null : key, 0, 0, 0, 0);
            var wasted = items.Where(item => item.DoneAt is not null).ToList();
            _lines[key] = line with
            {
                Orders = line.Orders + orders,
                Items = line.Items + items.Count,
                Wasted = line.Wasted + wasted.Count,
                WastedAmount = line.WastedAmount + wasted.Sum(item => item.UnitPrice),
            };
        }
    }
}
