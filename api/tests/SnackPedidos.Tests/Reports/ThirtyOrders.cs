using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Tests.Rules;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Reports;

/// <summary>
/// Una noche completa con 30 pedidos, por los mismos comandos que manda la tableta. Las cuentas de esta noche se hicieron
/// a mano y están escritas en la prueba: aquí solo se vende.
/// </summary>
internal sealed class ThirtyOrders(ApiHost api, TestStore store)
{
    /// <summary>
    /// Hora, productos, forma de pago y minutos de espera. E = elote de $50, Q = elote con queso de $60, P = papas de $35,
    /// A = agua de $20.
    /// </summary>
    private static readonly (string At, string Items, string Method, int Wait)[] Sold =
    [
        ("18:00", "E", "cash", 5), ("18:04", "Q", "card", 7), ("18:09", "P", "cash", 4), ("18:15", "EP", "transfer", 10),
        ("18:22", "A", "cash", 2), ("18:31", "EE", "cash", 12), ("18:40", "PA", "card", 6), ("18:48", "QA", "cash", 9),
        ("18:55", "PP", "cash", 8), ("19:02", "E", "cash", 11), ("19:05", "EA", "transfer", 13), ("19:08", "P", "cash", 7),
        ("19:12", "Q", "cash", 14), ("19:16", "EPA", "card", 15), ("19:20", "AA", "cash", 3), ("19:25", "P", "cash", 9),
        ("19:29", "E", "cash", 16), ("19:33", "QP", "card", 12), ("19:38", "E", "cash", 10), ("19:44", "PA", "cash", 8),
        ("19:51", "EE", "transfer", 17), ("19:57", "A", "cash", 2), ("20:03", "E", "cash", 6), ("20:10", "P", "card", 5),
        ("20:18", "Q", "cash", 8), ("20:26", "EA", "cash", 9), ("20:35", "P", "cash", 4), ("20:47", "E", "cash", 0),
        ("20:58", "EP", "cash", 10), ("21:10", "A", "cash", 9),
    ];

    private readonly Guid _dayId = Guid.CreateVersion7();
    private readonly Guid _chips = Guid.CreateVersion7();
    private readonly Guid _water = Guid.CreateVersion7();
    private readonly Guid _cups = Guid.CreateVersion7();
    private readonly StoreClock _clock = new("America/Matamoros");

    public DateOnly Date { get; private set; }

    public Guid DayId => _dayId;

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    public async Task SellAsync()
    {
        // Mañana, para que toda la noche quede después de que empezó de verdad.
        Date = _clock.DateOf(api.Clock.GetUtcNow()).AddDays(1);
        api.Clock.Advance(At("23:00") - api.Clock.GetUtcNow());
        await AddMenuAsync();
        await ApplyAsync("17:50", "day.open", new { salesDayId = _dayId, openingCash = 500 });
        foreach (var (index, order) in Sold.Index())
        {
            await SellAsync(index + 1, order.At, order.Items, order.Method, order.Wait);
        }

        await ApplyAsync("18:30", "cash.move", new { movementId = Guid.CreateVersion7(), kind = "out", reason = "Hielo", amount = 60 });
        await ApplyAsync("19:00", "cash.move", new { movementId = Guid.CreateVersion7(), kind = "in", reason = "Cambio", amount = 200 });
        await ApplyAsync("20:00", "cash.move", new { movementId = Guid.CreateVersion7(), kind = "out", reason = "Hielo", amount = 45 });
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Counter.Http.PostAsJsonAsync(
            "/api/device/connectivity", new ConnectivityRequest([new(Guid.CreateVersion7(), At("19:30"), At("19:42"), 2)]), Token));
    }

    /// <summary>Faltaron $10 en la caja y dos vasos en la repisa.</summary>
    public async Task CloseAsync()
    {
        await ApplyAsync("22:00", "day.close", new
        {
            salesDayId = _dayId,
            countedCash = 1690,
            countedCard = 350,
            countedTransfer = 255,
            leftForNext = 500,
            differenceReason = "Se dio cambio de más",
        });
        await store.EditAsync(db =>
        {
            db.Add(new StockMovement { SupplyId = _cups, Kind = StockMovementKind.Count, Quantity = -2, CreatedAt = At("22:05") });
            db.Add(new Attendance { StaffMemberId = store.CashierId, CheckInAt = At("17:45"), CheckOutAt = At("21:45"), CheckOutConfirmed = true });
            db.Add(new Attendance { StaffMemberId = store.OwnerId, CheckInAt = At("17:30"), MissingCheckOut = true });
            db.Add(new Attendance { StaffMemberId = store.CashierId, CheckInAt = At("12:00"), CheckOutAt = At("13:00"), CheckOutConfirmed = true, RemovedAt = At("14:00") });
            return Task.CompletedTask;
        });
    }

    public DateTimeOffset At(string time) => _clock.At(Date, TimeOnly.Parse(time, System.Globalization.CultureInfo.InvariantCulture));

    private Task AddMenuAsync() => store.EditAsync(async db =>
    {
        (await db.Set<Business>().SingleAsync(Token)).CashierCanRefund = true;
        db.Add(new Product { Id = _chips, CategoryId = store.CategoryId, Name = "Papas", BasePrice = 35 });
        db.Add(new Product { Id = _water, CategoryId = store.CategoryId, Name = "Agua", BasePrice = 20 });
        db.Add(new ProductOptionGroup { ProductId = store.ProductId, OptionGroupId = store.OptionGroupId });
        db.Add(new Supply { Id = _cups, Name = "Vasos", EstimatedStock = 100 });
        db.Add(new RecipeLine { ProductId = store.ProductId, SupplyId = _cups, Quantity = 1 });
        db.Add(new RecipeLine { ProductId = _chips, SupplyId = _cups, Quantity = 0.5m });
        db.Add(new StockMovement { SupplyId = _cups, Kind = StockMovementKind.Count, Quantity = 100, CreatedAt = At("17:55") });
    });

    private async Task SellAsync(int folio, string at, string letters, string method, int wait)
    {
        var orderId = Guid.CreateVersion7();
        var start = At(at);
        var items = letters.Select(Read).ToList();
        await ApplyAsync(start, "order.create", new
        {
            orderId,
            salesDayId = _dayId,
            folio,
            publicToken = ScenarioShop.NewPublicToken(),
            customerName = folio == 1 ? "=Ana, la de siempre" : null,
            items = items.Select(item => new { itemId = item.Id, productId = item.ProductId, optionIds = item.Options, unitPrice = item.Price }),
            payments = new[] { NewPayment(method, items.Sum(item => item.Price)) },
        });

        // El 3 agregó un agua y el 30 un elote, cuando ya habían pagado lo demás.
        if ((folio == 3 ? 'A' : folio == 30 ? 'E' : ' ') is var extra && extra != ' ')
        {
            var added = Read(extra);
            await ApplyAsync(start.AddMinutes(1), "order.addItems", new
            {
                orderId,
                items = new[] { new { itemId = added.Id, productId = added.ProductId, optionIds = added.Options, unitPrice = added.Price } },
                payments = new[] { NewPayment("cash", added.Price) },
            });
            items.Add(added);
        }

        if (folio == 28)
        {
            await ApplyAsync(start.AddMinutes(3), "order.cancel", new { orderId, reason = "Se arrepintió" });
            await RefundAsync(orderId, start.AddMinutes(3), 50);
            return;
        }

        foreach (var item in items)
        {
            await ApplyAsync(start.AddMinutes(wait), "item.setDone", new { orderId, itemId = item.Id, done = true });
        }

        if (folio == 29)
        {
            await ApplyAsync(start.AddMinutes(wait + 2), "item.cancel", new { orderId, itemId = items[1].Id, reason = "Se cayó" });
            await RefundAsync(orderId, start.AddMinutes(wait + 2), 35);
        }

        await ApplyAsync(start.AddMinutes(wait + 3), "order.deliver", new { orderId });
    }

    private Task RefundAsync(Guid orderId, DateTimeOffset at, decimal amount) =>
        ApplyAsync(at, "payment.add", new { orderId, paymentId = Guid.CreateVersion7(), kind = "refund", method = "cash", amount });

    private static object NewPayment(string method, decimal amount) =>
        new { paymentId = Guid.CreateVersion7(), method, amount, tendered = (decimal?)null, verified = true };

    private (Guid Id, Guid ProductId, Guid[] Options, decimal Price) Read(char letter) => letter switch
    {
        'E' => (Guid.CreateVersion7(), store.ProductId, [], 50),
        'Q' => (Guid.CreateVersion7(), store.ProductId, [store.OptionId], 60),
        'P' => (Guid.CreateVersion7(), _chips, [], 35),
        _ => (Guid.CreateVersion7(), _water, [], 20),
    };

    private Task ApplyAsync(string at, string type, object payload) => ApplyAsync(At(at), type, payload);

    private Task ApplyAsync(DateTimeOffset at, string type, object payload) => store.Counter.ApplyAsync(store.CashierId, type, payload, at);
}
