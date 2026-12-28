using System.Net;
using System.Text;
using SnackPedidos.Api.Reports;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Reports;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Reports;

public sealed class ReportTests(ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    /// <summary>
    /// Las cuentas a mano: 30 pedidos menos el 28, que se canceló. Elotes 20 × $50 + 5 quesos × $10 = $1,050; papas
    /// 12 × $35 = $420; aguas 12 × $20 = $240. Tarjeta 60 + 55 + 105 + 95 + 35 = $350; transferencia 85 + 70 + 100 = $255; el
    /// resto, $1,105, en efectivo. Esperado: 500 + 1,105 + 200 − 105 + 350 + 255 = $2,305.
    /// </summary>
    [Fact]
    public async Task El_reporte_coincide_con_las_cuentas_a_mano_de_30_pedidos()
    {
        using var store = await TestStore.CreateAsync(api);
        await PracticeAsync(store);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.PostAsync("/api/admin/plan/start", null, Token));
        var night = new ThirtyOrders(api, store);
        await night.SellAsync();
        await night.CloseAsync();
        await AddNoticesAsync(store, night.DayId);
        using var owner = await api.SignInAsync(store.Shop);

        var view = await ReadAsync(owner);
        var report = view.Report;

        Assert.Equal((night.Date, night.Date, night.Date, night.Date), (view.From, view.To, view.Latest, view.First!.Value));
        Assert.Equal((29, 1710m), (report.Orders, report.Sales));
        Assert.Equal((2, 70m), (report.AddedItems, report.AddedSales));
        Assert.Equal(9m, report.TypicalWaitMinutes);
        Assert.Equal(new MoneyByMethod(1105, 350, 255), report.Collected);
        Assert.Equal([new(18, 9), new(19, 13), new(20, 6), new(21, 1)], report.Hours);
        Assert.Equal(
            [("Elotes de prueba grande", 20, 1050m), ("Papas", 12, 420m), ("Agua", 12, 240m)],
            report.Products.Select(product => (product.Name, product.Units, product.Sales)));
        Assert.Equal(
            [new(CashMovementKind.In, "Cambio", 1, 200), new(CashMovementKind.Out, "Hielo", 2, 105)], report.Movements);
        Assert.Equal([new("Se arrepintió", 1, 1, 0, 0), new("Se cayó", 0, 1, 1, 35)], report.CancelsByReason);
        Assert.Equal([new("Caro", 1, 2, 1, 35)], report.CancelsByPerson);

        // 20 elotes a un vaso y 13 papas a medio vaso, contando las que se cayeron: 26.5. Al contar faltaron 2 más.
        var cups = Assert.Single(report.Supplies);
        Assert.Equal(("Vasos", 26.5m, 28.5m), (cups.Name, cups.Used, cups.Counted));
        Assert.Equal([("Caro", 1, 240, 0), ("Ana", 0, 0, 1)], report.Staff.Select(person => (person.Name, person.Shifts, person.Minutes, person.Incomplete)));
        Assert.Equal(12, report.OfflineMinutes);
        Assert.Equal((2, 1), (view.NoticesSent, view.NoticesFailed));

        var day = Assert.Single(report.Days);
        Assert.Equal((night.DayId, 29, 1710m), (day.Id, day.Orders, day.Sales));
        Assert.Equal((2305m, 2295m, "Se dio cambio de más"), (day.Expected, day.Counted, day.DifferenceReason));
        Assert.Equal(("Caro", "Caro"), (day.OpenedBy, day.ClosedBy));

        await CheckFilesAsync(owner, night.Date);
    }

    [Fact]
    public async Task Con_la_caja_abierta_el_reporte_ya_cuenta_y_no_adelanta_lo_esperado()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        await StartAsync(store);
        await store.Counter.ApplyAsync(store.CashierId, "day.open", new { salesDayId = store.DayId, openingCash = 500 }, api.Clock.GetUtcNow());
        await store.SellAsync(paid: 50);

        var day = Assert.Single((await ReadAsync(store.Owner)).Report.Days);

        Assert.Equal((1, 50m, new MoneyByMethod(50, 0, 0)), (day.Orders, day.Sales, day.Collected));
        Assert.Null(day.Expected);
        Assert.Null(day.Counted);
    }

    [Fact]
    public async Task Lo_de_practica_nunca_aparece()
    {
        using var store = await TestStore.CreateAsync(api);
        await store.SellAsync(paid: 50);

        var view = await ReadAsync(store.Owner);

        Assert.True(view.IsPractice);
        Assert.Null(view.First);
        Assert.Null(view.Trial);
        Assert.Equal((0, 0m), (view.Report.Orders, view.Report.Sales));
        Assert.Empty(view.Report.Days);
        Assert.Empty(view.Report.Staff);
    }

    [Theory]
    [InlineData("summary?from=2027-02-02&to=2027-02-01")]
    [InlineData("summary?from=2027-01-01&to=2027-04-04")]
    [InlineData("summary?from=1500-01-01")]
    [InlineData("orders?from=2027-01-01&to=2028-01-01")]
    public async Task Las_fechas_malas_se_explican(string path)
    {
        using var owner = await api.SignInAsync(await api.CreateShopAsync());

        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, owner.GetAsync($"/api/admin/reports/{path}", Token));
    }

    [Fact]
    public async Task Los_reportes_los_ven_el_dueno_y_el_encargado()
    {
        using var store = await TestStore.CreateAsync(api);
        var (_, manager, password) = await api.HireAsync(store.Owner, StaffRole.Manager);
        var (_, cashier, cashierPassword) = await api.HireAsync(store.Owner, StaffRole.Cashier);
        using var allowed = await api.SignInAsync(manager, password);
        using var denied = await api.SignInAsync(cashier, cashierPassword);

        foreach (var path in new[] { "today", "reports/summary", "reports/orders?from=2027-01-01&to=2027-01-01" })
        {
            await ApiHost.ExpectAsync(HttpStatusCode.OK, allowed.GetAsync($"/api/admin/{path}", Token));
            await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, denied.GetAsync($"/api/admin/{path}", Token));
        }
    }

    [Fact]
    public async Task Hoy_dice_como_va_el_dia_y_que_hace_falta()
    {
        using var store = await TestStore.CreateAsync(api);
        var (readyId, itemId) = await store.SellAsync(1, paid: 50);
        await store.SellAsync(2);
        var (cancelled, _) = await store.SellAsync(3);
        await store.FinishAsync(readyId, itemId);
        await store.Counter.ApplyAsync(store.CashierId, "order.cancel", new { orderId = cancelled, reason = "Se arrepintió" });
        var now = api.Clock.GetUtcNow();
        await store.EditAsync(db =>
        {
            var cups = new Supply { Name = "Vasos", MinStock = 10, EstimatedStock = 8 };
            db.Add(cups);
            db.Add(new StockAlert { SupplyId = cups.Id, Estimated = 8, CreatedAt = now });
            db.Add(new Attendance { StaffMemberId = store.CashierId, CheckInAt = now.AddHours(-2) });
            db.Add(new Attendance { StaffMemberId = store.OwnerId, CheckInAt = now.AddHours(-17) });
            return Task.CompletedTask;
        });

        var today = await ApiHost.ReadAsync<TodayView>(store.Owner.GetAsync("/api/admin/today", Token));

        var day = today.Day!;
        Assert.Equal((2, 100m, 50m, 1, 1), (day.Orders, day.Sales, day.Pending, day.Preparing, day.Ready));
        Assert.Equal((true, "Caro", null), (day.IsPractice, day.OpenedBy, day.ClosedAt));
        Assert.Equal(new MoneyByMethod(50, 0, 0), day.Collected);
        Assert.Equal("Vasos", Assert.Single(today.StockAlerts).Name);
        Assert.Equal("Caro", Assert.Single(today.Working).Name);
    }

    [Fact]
    public async Task Hoy_no_falla_en_un_negocio_recien_creado()
    {
        using var owner = await api.SignInAsync(await api.CreateShopAsync());

        var today = await ApiHost.ReadAsync<TodayView>(owner.GetAsync("/api/admin/today", Token));

        Assert.Null(today.Day);
        Assert.Empty(today.Working);
    }

    [Fact]
    public void Si_se_quita_el_ultimo_producto_el_pedido_cancelado_lleva_ese_motivo()
    {
        var at = new DateTimeOffset(2027, 1, 5, 2, 0, 0, TimeSpan.Zero);
        var order = new ReportedOrder(Guid.CreateVersion7(), Guid.CreateVersion7(), 1, null, null, OrderStatus.Cancelled, null, at, null, null, at.AddMinutes(9));
        var first = NewItem(order, at.AddMinutes(4), "Se cayó", done: true);
        var last = NewItem(order, at.AddMinutes(9), null, done: false);
        var data = Empty with
        {
            Orders = [order],
            Items = [first, last],
            Cancels = [new(order.Id, at.AddMinutes(4), "Caro"), new(order.Id, at.AddMinutes(9), "Beto")],
        };

        var report = ReportCalculator.Calculate(data, new StoreClock("America/Matamoros"));

        Assert.Equal([new(null, 1, 1, 0, 0), new("Se cayó", 0, 1, 1, 50)], report.CancelsByReason);
        Assert.Equal([new("Beto", 1, 1, 0, 0), new("Caro", 0, 1, 1, 50)], report.CancelsByPerson);
        Assert.Equal((0, 0m), (report.Orders, report.Sales));
    }

    private static ReportData Empty { get; } = new([], [], [], [], [], [], [], [], []);

    private static ReportedItem NewItem(ReportedOrder order, DateTimeOffset cancelledAt, string? reason, bool done) => new(
        order.Id, Guid.CreateVersion7(), "Elote", 50, false, RequestState.None, done ? order.CreatedAt : null, cancelledAt, reason);

    /// <summary>Un día de práctica completo, que no debe asomarse en ninguna cuenta.</summary>
    private async Task PracticeAsync(TestStore store)
    {
        var (orderId, itemId) = await store.SellAsync(paid: 50);
        await store.FinishAsync(orderId, itemId);
        await store.Counter.ApplyAsync(store.CashierId, "order.deliver", new { orderId });
        await store.Counter.ApplyAsync(
            store.CashierId, "day.close", new { salesDayId = store.DayId, countedCash = 550, countedCard = 0, countedTransfer = 0, leftForNext = 300 });
    }

    private static Task StartAsync(TestStore store) =>
        ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.PostAsync("/api/admin/plan/start", null, Token));

    private static Task<ReportView> ReadAsync(HttpClient owner) =>
        ApiHost.ReadAsync<ReportView>(owner.GetAsync("/api/admin/reports/summary", Token));

    private static Task AddNoticesAsync(TestStore store, Guid dayId) => store.EditAsync(db =>
    {
        var visitor = new Visitor { TokenHash = ApiHost.Unique("visitante"), LastSeenAt = DateTimeOffset.UtcNow };
        var subscription = new PushSubscription
        {
            Endpoint = "https://avisos.prueba.test/1",
            P256dh = "llave",
            Auth = "secreto",
            VisitorId = visitor.Id,
            CreatedAt = DateTimeOffset.UtcNow,
        };
        db.Add(visitor);
        db.Add(subscription);
        NoticeStatus[] statuses = [NoticeStatus.Sent, NoticeStatus.Sent, NoticeStatus.Failed, NoticeStatus.Cancelled];
        var orders = db.Set<CustomerOrder>().Where(order => order.SalesDayId == dayId).OrderBy(order => order.Folio).Select(order => order.Id).Take(4).ToList();
        db.AddRange(orders.Zip(statuses, (orderId, status) => new Notice { OrderId = orderId, PushSubscriptionId = subscription.Id, Status = status }));
        return Task.CompletedTask;
    });

    private static async Task CheckFilesAsync(HttpClient owner, DateOnly date)
    {
        var orders = await DownloadAsync("orders");
        Assert.Equal(31, orders.Length);
        Assert.Contains(",\"'=Ana, la de siempre\",Entregado,", orders[1], StringComparison.Ordinal);
        Assert.EndsWith(",5,1,50.00,", orders[1], StringComparison.Ordinal);
        Assert.EndsWith(",Se arrepintió", orders[28], StringComparison.Ordinal);
        Assert.Equal("Papas,12,420.00", (await DownloadAsync("products"))[2]);
        Assert.EndsWith(",29,1710.00,1105.00,350.00,255.00,2305.00,2295.00,-10.00,Se dio cambio de más", (await DownloadAsync("days"))[1], StringComparison.Ordinal);
        Assert.Equal("Salida,Hielo,2,105.00", (await DownloadAsync("movements"))[2]);
        Assert.Equal("Motivo,Se cayó,0,1,1,35.00", (await DownloadAsync("cancellations"))[2]);
        Assert.StartsWith("Vasos,piezas,26.5", (await DownloadAsync("supplies"))[1], StringComparison.Ordinal);
        Assert.StartsWith("Caro,1,4", (await DownloadAsync("staff"))[1], StringComparison.Ordinal);
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, owner.GetAsync($"/api/admin/reports/clientes?from={date:yyyy-MM-dd}&to={date:yyyy-MM-dd}", Token));

        async Task<string[]> DownloadAsync(string kind)
        {
            using var response = await owner.GetAsync($"/api/admin/reports/{kind}?from={date:yyyy-MM-dd}&to={date:yyyy-MM-dd}", Token);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.EndsWith($"{date:yyyy-MM-dd}.csv", response.Content.Headers.ContentDisposition!.FileNameStar, StringComparison.Ordinal);
            var bytes = await response.Content.ReadAsByteArrayAsync(Token);
            Assert.Equal(Encoding.UTF8.Preamble.ToArray(), bytes[..3]);
            return Encoding.UTF8.GetString(bytes[3..]).Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        }
    }
}
