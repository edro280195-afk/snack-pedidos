using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Domain.Supplies;

namespace SnackPedidos.Domain.Reports;

/// <summary>Los archivos que se pueden descargar. Llevan los mismos números que la pantalla.</summary>
public static class ReportFiles
{
    /// <summary>El nombre de cada archivo en la dirección, y cómo se guarda en la computadora.</summary>
    public static IReadOnlyDictionary<string, (string FileName, Func<ReportData, Report, StoreClock, CsvTable> Write)> All { get; } =
        new Dictionary<string, (string, Func<ReportData, Report, StoreClock, CsvTable>)>
        {
            ["days"] = ("cortes", WriteDays),
            ["orders"] = ("pedidos", WriteOrders),
            ["products"] = ("productos", WriteProducts),
            ["movements"] = ("entradas-y-salidas", WriteMovements),
            ["cancellations"] = ("cancelaciones", WriteCancels),
            ["supplies"] = ("insumos", WriteSupplies),
            ["staff"] = ("horas", WriteStaff),
        };

    private static CsvTable WriteDays(ReportData data, Report report, StoreClock clock)
    {
        var table = new CsvTable(
            "Día", "Caja", "Abrió", "Hora de apertura", "Cerró", "Hora de cierre", "Pedidos", "Venta", "Efectivo", "Tarjeta", "Transferencia",
            "Esperado", "Contado", "Diferencia", "Motivo");
        foreach (var day in report.Days)
        {
            table.Add(
                day.LabelDate,
                day.Sequence,
                day.OpenedBy,
                clock.Local(day.OpenedAt),
                day.ClosedBy,
                Local(clock, day.ClosedAt),
                day.Orders,
                day.Sales,
                day.Collected.Cash,
                day.Collected.Card,
                day.Collected.Transfer,
                day.Expected,
                day.Counted,
                day.Counted - day.Expected,
                day.DifferenceReason);
        }

        return table;
    }

    private static CsvTable WriteOrders(ReportData data, Report report, StoreClock clock)
    {
        var table = new CsvTable(
            "Día", "Pedido", "Cliente", "Estado", "Creado", "Listo", "Entregado", "Espera (min)", "Productos", "Venta", "Motivo de cancelación");
        var days = data.Days.ToDictionary(day => day.Id);
        var items = data.Items.Where(ReportCalculator.Counts).ToLookup(item => item.OrderId);
        foreach (var order in data.Orders.OrderBy(order => days[order.DayId].LabelDate).ThenBy(order => order.CreatedAt).ThenBy(order => order.Folio))
        {
            var isCancelled = order.Status == OrderStatus.Cancelled;
            table.Add(
                days[order.DayId].LabelDate,
                $"{order.FolioLetter}{order.Folio}",
                order.CustomerName,
                order.Status switch
                {
                    OrderStatus.Open => "Preparando",
                    OrderStatus.Ready => "Listo",
                    OrderStatus.Delivered => "Entregado",
                    _ => "Cancelado",
                },
                clock.Local(order.CreatedAt),
                Local(clock, order.ReadyAt),
                Local(clock, order.DeliveredAt),
                isCancelled ? null : ReportCalculator.WaitOf(order),
                isCancelled ? 0 : items[order.Id].Count(),
                isCancelled ? 0 : items[order.Id].Sum(item => item.UnitPrice),
                order.CancelReason);
        }

        return table;
    }

    private static CsvTable WriteProducts(ReportData data, Report report, StoreClock clock)
    {
        var table = new CsvTable("Producto", "Unidades", "Venta");
        foreach (var product in report.Products)
        {
            table.Add(product.Name, product.Units, product.Sales);
        }

        return table;
    }

    private static CsvTable WriteMovements(ReportData data, Report report, StoreClock clock)
    {
        var table = new CsvTable("Tipo", "Motivo", "Veces", "Total");
        foreach (var movement in report.Movements)
        {
            table.Add(movement.Kind == CashMovementKind.In ? "Entrada" : "Salida", movement.Reason, movement.Times, movement.Amount);
        }

        return table;
    }

    private static CsvTable WriteCancels(ReportData data, Report report, StoreClock clock)
    {
        var table = new CsvTable("Agrupado por", "Nombre", "Pedidos", "Productos", "Ya estaban hechos", "Merma");
        Add("Motivo", report.CancelsByReason);
        Add("Persona", report.CancelsByPerson);
        return table;

        void Add(string group, IReadOnlyList<ReportCancel> lines)
        {
            foreach (var line in lines)
            {
                table.Add(group, line.Name ?? "Sin motivo", line.Orders, line.Items, line.Wasted, line.WastedAmount);
            }
        }
    }

    private static CsvTable WriteSupplies(ReportData data, Report report, StoreClock clock)
    {
        var table = new CsvTable("Insumo", "Medida", "Usado calculado", "Usado contado", "Diferencia");
        foreach (var supply in report.Supplies)
        {
            table.Add(
                supply.Name,
                supply.Unit switch
                {
                    SupplyUnit.Gram => "gramos",
                    SupplyUnit.Milliliter => "mililitros",
                    _ => "piezas",
                },
                supply.Used,
                supply.Counted,
                supply.Counted - supply.Used);
        }

        return table;
    }

    private static CsvTable WriteStaff(ReportData data, Report report, StoreClock clock)
    {
        var table = new CsvTable("Persona", "Turnos", "Horas", "Sin salida");
        foreach (var person in report.Staff)
        {
            table.Add(person.Name, person.Shifts, Math.Round(person.Minutes / 60m, 2, MidpointRounding.AwayFromZero), person.Incomplete);
        }

        return table;
    }

    private static DateTime? Local(StoreClock clock, DateTimeOffset? at) => at is { } moment ? clock.Local(moment) : null;
}
