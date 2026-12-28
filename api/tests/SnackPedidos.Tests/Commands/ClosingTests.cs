using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SnackPedidos.Api.Administration;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Commands;

/// <summary>Todo peso tiene nombre: quién abrió, quién cobró, quién cerró, desde qué tableta, y queda guardado.</summary>
public sealed class ClosingTests(DatabaseFixture database, ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task El_corte_dice_quien_hizo_cada_cosa_y_desde_que_mostrador()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var beto = await ApiHost.HireWithPinAsync(store.Owner, StaffRole.Cashier, name: "Beto");
        using var second = await store.LinkAsync(DeviceRole.Counter, beto);
        Assert.Equal("not_allowed", await second.TryAsync(beto, "day.open", new { salesDayId = store.DayId, openingCash = 500 }));

        await store.Counter.ApplyAsync(store.CashierId, "day.open", new
        {
            salesDayId = store.DayId,
            openingCash = 500,
            counts = new[] { new { denomination = 200, quantity = 2, attempt = 1 }, new { denomination = 100, quantity = 1, attempt = 1 } },
        });
        var sold = await SellAsync(store, store.Counter, store.CashierId, 1, "cash");
        await SellAsync(store, second, beto, 1, "card");
        await SellAsync(store, second, beto, 2, "cash");
        await second.ApplyAsync(beto, "cash.move", new { movementId = Guid.CreateVersion7(), kind = "out", reason = "Hielo", amount = 30 });

        var open = (await ReadAsync<ClosingMonth>(store, string.Empty)).Open!;
        Assert.Equal(("Caro", 150m, null), (open.OpenedBy, open.Collected, open.Difference));
        Assert.Null((await ReadAsync<ClosingDetail>(store, $"/{open.Id}")).Result);

        await DeliverAllAsync(store);
        await store.Counter.ApplyAsync(store.CashierId, "day.close", new
        {
            salesDayId = store.DayId,
            countedCash = 550,
            countedCard = 50,
            countedTransfer = 0,
            leftForNext = 300,
            differenceReason = "Se cayó un billete atrás del refri y no lo alcanzamos",
            counts = new[]
            {
                new { denomination = 500, quantity = 1, attempt = 1 },
                new { denomination = 500, quantity = 1, attempt = 2 },
                new { denomination = 50, quantity = 1, attempt = 2 },
            },
        });

        var month = await ReadAsync<ClosingMonth>(store, string.Empty);
        var summary = Assert.Single(month.Closings);
        Assert.Null(month.Open);
        Assert.Equal(("Caro", "Caro", 150m, -20m), (summary.OpenedBy, summary.ClosedBy, summary.Collected, summary.Difference));

        var detail = await ReadAsync<ClosingDetail>(store, $"/{summary.Id}");
        Assert.Equal(("Caro", "Mostrador", true), (detail.Opened.Person, detail.Opened.Device, detail.Opened.SignedIn));
        Assert.Equal(("Caro", "Mostrador", true), (detail.Closed!.Person, detail.Closed.Device, detail.Closed.SignedIn));
        Assert.Equal(
            [(PaymentMethod.Cash, 570m, 550m), (PaymentMethod.Card, 50m, 50m), (PaymentMethod.Transfer, 0m, 0m)],
            detail.Result!.Methods.Select(line => (line.Method, line.Expected, line.Counted)));
        Assert.Equal(("Se cayó un billete atrás del refri y no lo alcanzamos", 300m), (detail.Result.DifferenceReason, detail.Result.LeftForNext));
        Assert.Equal(
            [(CashCountKind.Opening, 1, 500m), (CashCountKind.Closing, 1, 500m), (CashCountKind.Closing, 2, 550m)],
            detail.Counts.Select(count => (count.Kind, count.Attempt, count.Total)));
        Assert.Equal([("Beto", 2, 50m, 50m), ("Caro", 1, 50m, 0m)], detail.ByPerson.Select(line => (line.Name, line.Payments, line.Cash, line.Card)));
        Assert.Equal([("Mostrador 2", 100m), ("Mostrador", 50m)], detail.ByDevice.Select(line => (line.Name, line.Cash + line.Card)));
        Assert.Equal(("Hielo", "Beto", "Mostrador 2"), detail.Movements.Select(line => (line.Reason, line.Person, line.Device)).Single());

        // Los dos mostradores propusieron el número 1: el servidor le dio el siguiente al segundo.
        Assert.Equal([1, 2, 3], detail.Payments.Select(payment => payment.Folio));
        Assert.All(detail.Payments, payment => Assert.True(payment is { SignedIn: true, OrderDate: null }));
        Assert.Equal(1, sold);
    }

    [Fact]
    public async Task Sin_haber_entrado_en_esa_tableta_no_se_abre_ni_se_corta_a_nombre_de_nadie()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var day = new { salesDayId = store.DayId, openingCash = 100 };
        var close = new { salesDayId = store.DayId, countedCash = 100, countedCard = 0, countedTransfer = 0, leftForNext = 0 };

        Assert.Equal("sign_in_required", await store.Counter.TryAsync(store.OwnerId, "day.open", day));
        await store.Counter.ApplyAsync(store.CashierId, "day.open", day);
        Assert.Equal("sign_in_required", await store.Counter.TryAsync(store.OwnerId, "day.close", close));
    }

    [Fact]
    public async Task Lo_que_se_hizo_sin_internet_se_guarda_y_queda_marcado()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        await store.Counter.ApplyAsync(store.OwnerId, "day.open", new { salesDayId = store.DayId, openingCash = 100, offline = true });
        await SellAsync(store, store.Counter, store.OwnerId, 1, "cash");
        await store.Counter.ApplyAsync(
            store.OwnerId, "cash.move", new { movementId = Guid.CreateVersion7(), kind = "in", reason = "Cambio", amount = 50 });
        await DeliverAllAsync(store);
        await store.Counter.ApplyAsync(
            store.OwnerId,
            "day.close",
            new { salesDayId = store.DayId, countedCash = 200, countedCard = 0, countedTransfer = 0, leftForNext = 0, offline = true });

        var detail = await ReadAsync<ClosingDetail>(store, $"/{store.DayId}");
        Assert.Equal(("Ana", false), (detail.Opened.Person, detail.Opened.SignedIn));
        Assert.Equal(("Ana", false), (detail.Closed!.Person, detail.Closed.SignedIn));
        Assert.False(Assert.Single(detail.Payments).SignedIn);
        Assert.False(Assert.Single(detail.Movements).SignedIn);
    }

    [Fact]
    public async Task Un_precio_distinto_al_del_menu_se_acepta_y_queda_marcado_en_el_corte()
    {
        using var store = await TestStore.CreateAsync(api);
        var menuPrice = await store.QueryAsync(db => db.Set<Product>().Where(product => product.Id == store.ProductId).Select(product => product.BasePrice).SingleAsync(Token));
        await SellAtAsync(store, 1, menuPrice);
        await SellAtAsync(store, 2, menuPrice - 7);

        var marked = Assert.Single((await ReadAsync<ClosingDetail>(store, $"/{store.DayId}")).Prices);

        Assert.Equal((2, menuPrice - 7, menuPrice), (marked.Folio, marked.Charged, marked.MenuPrice));
        Assert.Equal(("Caro", "Mostrador"), (marked.Person, marked.Device));
    }

    [Fact]
    public async Task Cambiar_el_menu_despues_de_vender_no_marca_lo_que_ya_se_vendio()
    {
        using var store = await TestStore.CreateAsync(api);
        var menuPrice = await store.QueryAsync(db => db.Set<Product>().Where(product => product.Id == store.ProductId).Select(product => product.BasePrice).SingleAsync(Token));
        await SellAtAsync(store, 1, menuPrice);

        await store.EditAsync(async db => (await db.Set<Product>().SingleAsync(product => product.Id == store.ProductId, Token)).BasePrice = menuPrice + 10);

        Assert.Empty((await ReadAsync<ClosingDetail>(store, $"/{store.DayId}")).Prices);
    }

    [Fact]
    public async Task Los_cortes_se_consultan_por_mes_saltando_los_meses_vacios()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        Assert.Equal((null, 0), await ReadAsync<ClosingMonth>(store, string.Empty) is var none ? (none.Month, none.Closings.Count) : default);

        await store.EditAsync(async db =>
        {
            var device = await db.Set<Device>().FirstAsync(Token);
            foreach (var date in new[] { new DateOnly(2026, 3, 31), new DateOnly(2026, 8, 1), new DateOnly(2026, 8, 31) })
            {
                var at = new DateTimeOffset(date, new TimeOnly(20, 0), TimeSpan.Zero);
                db.Add(new SalesDay
                {
                    LabelDate = date,
                    OpenedAt = at,
                    OpenedBy = store.OwnerId,
                    OpenedDeviceId = device.Id,
                    ClosedAt = at.AddHours(8),
                    ClosedBy = store.OwnerId,
                    ClosedDeviceId = device.Id,
                });
            }
        });

        var latest = await ReadAsync<ClosingMonth>(store, string.Empty);
        Assert.Equal(("2026-08", "2026-03", null), (latest.Month, latest.PreviousMonth, latest.NextMonth));
        Assert.Equal([31, 1], latest.Closings.Select(closing => closing.LabelDate.Day));

        var march = await ReadAsync<ClosingMonth>(store, "?month=2026-03");
        Assert.Equal(("2026-03", null, "2026-08"), (march.Month, march.PreviousMonth, march.NextMonth));
        Assert.Equal(new DateOnly(2026, 3, 31), Assert.Single(march.Closings).LabelDate);
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, store.Owner.GetAsync("/api/admin/closings?month=marzo", Token));
    }

    [Theory]
    [InlineData(StaffRole.Manager, HttpStatusCode.OK)]
    [InlineData(StaffRole.Cashier, HttpStatusCode.Forbidden)]
    [InlineData(StaffRole.Kitchen, HttpStatusCode.Forbidden)]
    public async Task Los_cortes_los_ven_el_dueno_y_el_encargado(StaffRole role, HttpStatusCode expected)
    {
        using var store = await TestStore.CreateAsync(api);
        var (_, username, password) = await api.HireAsync(store.Owner, role);
        using var browser = await api.SignInAsync(username, password);

        await ApiHost.ExpectAsync(expected, browser.GetAsync("/api/admin/closings", Token));
        await ApiHost.ExpectAsync(expected, browser.GetAsync($"/api/admin/closings/{store.DayId}", Token));
    }

    [Fact]
    public async Task La_base_no_deja_borrar_ni_cambiar_un_corte_guardado()
    {
        using var store = await TestStore.CreateAsync(api);
        await store.SellAsync(paid: 50);
        await DeliverAllAsync(store);
        await store.Counter.ApplyAsync(
            store.CashierId, "cash.move", new { movementId = Guid.CreateVersion7(), kind = "in", reason = "Cambio", amount = 50 });
        await store.Counter.ApplyAsync(
            store.CashierId, "day.close", new { salesDayId = store.DayId, countedCash = 600, countedCard = 0, countedTransfer = 0, leftForNext = 0 });

        await using var app = await database.OpenConnectionAsync(database.AppConnection);
        foreach (var (sql, state) in new[]
        {
            ("DELETE FROM sales_day", PostgresErrorCodes.InsufficientPrivilege),
            ("DELETE FROM payment", PostgresErrorCodes.InsufficientPrivilege),
            ("DELETE FROM cash_movement", PostgresErrorCodes.InsufficientPrivilege),
            ("DELETE FROM cash_count", PostgresErrorCodes.InsufficientPrivilege),
            ("DELETE FROM order_event", PostgresErrorCodes.InsufficientPrivilege),
            ("UPDATE cash_movement SET amount = 1", PostgresErrorCodes.InsufficientPrivilege),
            ("UPDATE cash_count SET quantity = 1", PostgresErrorCodes.InsufficientPrivilege),
            ("UPDATE sales_day SET counted_cash = 1", PostgresErrorCodes.IntegrityConstraintViolation),
            ("UPDATE payment SET amount = 1", PostgresErrorCodes.IntegrityConstraintViolation),
            (
                """
                INSERT INTO payment (id, business_id, order_id, sales_day_id, kind, method, amount, staff_member_id, device_id, signed_in, created_at)
                SELECT gen_random_uuid(), business_id, order_id, sales_day_id, kind, method, 1, staff_member_id, device_id, true, created_at FROM payment
                """,
                PostgresErrorCodes.IntegrityConstraintViolation),
        })
        {
            await using var transaction = await app.BeginTransactionAsync(Token);
            await using var use = new NpgsqlCommand("SELECT set_config('app.business_id', @id, true)", app);
            use.Parameters.AddWithValue("id", store.Shop.BusinessId.ToString());
            await use.ExecuteNonQueryAsync(Token);
            await using var command = new NpgsqlCommand(sql, app);
            var error = await Assert.ThrowsAsync<PostgresException>(() => command.ExecuteNonQueryAsync(Token));
            Assert.True(state == error.SqlState, $"{sql}: {error.SqlState} {error.MessageText}");
        }

        // Ni siquiera con la cuenta que administra la base.
        await using var admin = await database.OpenConnectionAsync(database.AdminConnection);
        await using var erase = new NpgsqlCommand("DELETE FROM sales_day WHERE id = @id", admin);
        erase.Parameters.AddWithValue("id", store.DayId);
        Assert.Equal(PostgresErrorCodes.IntegrityConstraintViolation, (await Assert.ThrowsAsync<PostgresException>(() => erase.ExecuteNonQueryAsync(Token))).SqlState);
    }

    [Fact]
    public async Task El_permiso_de_caja_se_da_y_se_quita_a_cada_persona()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        var close = new { salesDayId = store.DayId, countedCash = 100, countedCard = 0, countedTransfer = 0, leftForNext = 0 };
        async Task SaveAsync(StaffRole role, bool runsSalesDay) => await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent,
            store.Owner.PutAsJsonAsync(
                $"/api/admin/staff/{store.CashierId}", new UpdateStaffRequest("Caro", role, true, runsSalesDay), ApiHost.Json, Token));
        async Task<bool> StoredAsync() => (await ApiHost.ReadAsync<List<StaffListItem>>(store.Owner.GetAsync("/api/admin/staff", Token)))
            .Single(person => person.Id == store.CashierId).CanRunSalesDay;

        await store.Counter.ApplyAsync(store.CashierId, "day.open", new { salesDayId = store.DayId, openingCash = 100 });
        await SaveAsync(StaffRole.Cashier, false);
        Assert.Equal("not_allowed", await store.Counter.TryAsync(store.CashierId, "day.close", close));

        // En cocina no aplica, y no debe quedar guardado para cuando regrese a caja.
        await SaveAsync(StaffRole.Kitchen, true);
        Assert.False(await StoredAsync());

        await SaveAsync(StaffRole.Cashier, true);
        Assert.True(await StoredAsync());
        await store.Counter.ApplyAsync(store.CashierId, "day.close", close);
    }

    private static async Task<int> SellAsync(TestStore store, TestTablet counter, Guid staffId, int folio, string method)
    {
        var order = new
        {
            orderId = Guid.CreateVersion7(),
            salesDayId = store.DayId,
            folio,
            publicToken = Rules.ScenarioShop.NewPublicToken(),
            items = new[] { new { itemId = Guid.CreateVersion7(), productId = store.ProductId, optionIds = Array.Empty<Guid>(), unitPrice = 50 } },
            payments = new[] { new { paymentId = Guid.CreateVersion7(), method, amount = 50, verified = true } },
        };
        var result = Assert.Single((await counter.SendAsync(TestTablet.Command(staffId, "order.create", order))).Results);
        Assert.Null(result.Code);
        return result.Folio!.Value;
    }

    private static Task SellAtAsync(TestStore store, int folio, decimal price) => store.Counter.ApplyAsync(store.CashierId, "order.create", new
    {
        orderId = Guid.CreateVersion7(),
        salesDayId = store.DayId,
        folio,
        publicToken = Rules.ScenarioShop.NewPublicToken(),
        items = new[] { new { itemId = Guid.CreateVersion7(), productId = store.ProductId, optionIds = Array.Empty<Guid>(), unitPrice = price } },
    });

    private static async Task DeliverAllAsync(TestStore store)
    {
        foreach (var order in (await store.Counter.StateAsync())["orders"]!.AsArray())
        {
            var orderId = order!["id"]!.GetValue<Guid>();
            foreach (var item in order["items"]!.AsArray())
            {
                await store.Counter.ApplyAsync(store.CashierId, "item.setDone", new { orderId, itemId = item!["id"]!.GetValue<Guid>(), done = true });
            }

            await store.Counter.ApplyAsync(store.CashierId, "order.deliver", new { orderId });
        }
    }

    private static Task<T> ReadAsync<T>(TestStore store, string path) =>
        ApiHost.ReadAsync<T>(store.Owner.GetAsync($"/api/admin/closings{path}", Token));
}
