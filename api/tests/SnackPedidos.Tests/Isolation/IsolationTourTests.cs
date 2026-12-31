using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Customers;
using SnackPedidos.Api.Devices;
using SnackPedidos.Api.Places;
using SnackPedidos.Api.Platform;
using SnackPedidos.Api.Schedules;
using SnackPedidos.Api.Stores;
using SnackPedidos.Api.Supplies;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Customers;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Domain.Supplies;
using SnackPedidos.Infrastructure.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Isolation;

/// <summary>
/// Recorrido permanente de la sección 3.6: el negocio A llama a todas las rutas con datos del negocio B.
/// Una ruta nueva sin su caso aquí detiene la integración continua.
/// </summary>
public sealed class IsolationTourTests(DatabaseFixture database, ApiHost api) : IClassFixture<ApiHost>
{
    private const string Mark = "MARCA-DE-B";
    private static readonly DateOnly LastMonth = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-30);

    /// <summary>El negocio B no abre ese día ni el siguiente. A escribe uno y quiere borrar el otro.</summary>
    private static readonly DateOnly ClosedDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(30);

    /// <summary>Lo que se conoce del negocio B: justo lo que un curioso podría conseguir.</summary>
    private sealed record Foreign(
        TestShop Shop, Guid CashierId, string CashierUsername, Guid DeviceId, Guid PendingPairingId, string UsedCode, TestStore Store, Guid PhotoId, Guid OrderId, string PublicToken)
    {
        /// <summary>Enlace de la tienda A, para juntarlo con el pedido de B.</summary>
        public string AttackerSlug { get; init; } = "otra-tienda";

        /// <summary>Un navegador que pidió avisos en la tienda B.</summary>
        public required SubscribeRequest Subscription { get; init; }

        public required Guid SupplyId { get; init; }
        public required Guid SupplierId { get; init; }

        /// <summary>Dinero que salió de la caja de B y del que faltan cuentas.</summary>
        public required Guid PendingId { get; init; }

        public required Guid AlertId { get; init; }
        public required Guid AttendanceId { get; init; }
        public required Guid ShiftId { get; init; }

        /// <summary>El enlace de lo que alguien le ordenó a B desde la app y sigue sin contestar.</summary>
        public required string PickupToken { get; init; }

        /// <summary>Un celular del que B ya no recibe pedidos.</summary>
        public required Guid BlockedId { get; init; }
    }

    private sealed record Case(string Path, object? Body, bool MustFail, string Query = "", string Method = "GET");

    /// <summary>Rutas que se pueden llamar sin haber entrado. Agregar una es una decisión, no un descuido.</summary>
    private static readonly string[] PublicRoutes =
    [
        "GET /health",
        "GET /health/database",
        "GET /api/auth/me",
        "POST /api/auth/login",
        "POST /api/auth/select-business",
        "POST /api/auth/logout",
        "POST /api/auth/reset-password",
        "POST /api/device/pairing",
        "POST /api/device/pairing/{id:guid}/claim",
        "GET /api/public/{business}/orders/{token}",
        "POST /api/public/{business}/pickups",
        "POST /api/public/{business}/orders/{token}/cancel",
        "POST /api/public/{business}/orders/{token}/requests",
        "POST /api/public/{business}/orders/{token}/push",
        "DELETE /api/public/{business}/orders/{token}/push",
        "POST /api/public/{business}/orders/{token}/install",
        "GET /api/public/{business}/hours",
        "GET /api/public/{business}/manifest",
        "POST /api/public/{business}/visitor",
        "GET /api/public/{business}/latest",
        "GET /api/public/stores",
        "GET /api/public/stores/map",
        "POST /api/public/places",
        "GET /api/public/{business}/store",
        "* /hubs/public/negotiate",
        "* /hubs/public",
        "POST /api/platform/login",
        "POST /api/platform/logout",
        "* /{*path}",
    ];

    private static readonly Dictionary<string, Func<Foreign, Case>> Cases = new()
    {
        ["GET /health"] = _ => Harmless("/health"),
        ["GET /health/database"] = _ => Harmless("/health/database"),
        ["* /{*path}"] = _ => Rejected("/api/no-existe"),

        ["GET /api/auth/me"] = _ => Harmless("/api/auth/me"),
        ["POST /api/auth/login"] = b => Rejected("/api/auth/login", new LoginRequest(b.Shop.Owner, b.Shop.Password)),
        ["POST /api/auth/select-business"] = b => Rejected("/api/auth/select-business", new SelectBusinessRequest(b.Shop.BusinessId)),
        ["POST /api/auth/logout"] = _ => Harmless("/api/auth/logout"),
        ["POST /api/auth/reset-password"] = b => Rejected("/api/auth/reset-password", new ResetPasswordRequest(b.Shop.BusinessId.ToString("N"), "Mazorca-ajena-1")),
        ["POST /api/auth/change-password"] = b => Rejected("/api/auth/change-password", new ChangePasswordRequest(b.Shop.Password, "Mazorca-ajena-1")),
        ["POST /api/auth/pin"] = b => Rejected("/api/auth/pin", new PinSignInRequest(b.CashierId, ApiHost.Pin)),
        ["POST /api/auth/confirm"] = b => Rejected("/api/auth/confirm", new ConfirmRequest(Password: b.Shop.Password)),
        ["PUT /api/auth/my-pin"] = _ => Harmless("/api/auth/my-pin", new PinRequest(ApiHost.Pin)),

        ["POST /api/device/link"] = _ => Harmless("/api/device/link", new LinkDeviceRequest(DeviceRole.Admin)),
        ["GET /api/device/people"] = _ => Harmless("/api/device/people"),
        ["POST /api/device/pairing"] = _ => Harmless("/api/device/pairing"),
        ["POST /api/device/pairing/{id:guid}/claim"] = b =>
            Rejected($"/api/device/pairing/{b.PendingPairingId}/claim", new PairingClaimRequest(new string('A', 43))),

        ["GET /api/device/ping"] = _ => Harmless("/api/device/ping"),
        ["GET /api/device/snapshot"] = _ => Harmless("/api/device/snapshot"),
        ["GET /api/device/changes"] = _ => Harmless("/api/device/changes", query: "since=0"),

        ["POST /api/device/live-pass"] = _ => Harmless("/api/device/live-pass"),
        ["PUT /api/device/alerts"] = _ => Harmless("/api/device/alerts", new AlertsRequest(new string('a', 60))),
        ["DELETE /api/device/alerts"] = _ => Harmless("/api/device/alerts"),
        ["POST /api/device/connectivity"] = _ => Harmless("/api/device/connectivity", new ConnectivityRequest(
            [new(Guid.CreateVersion7(), DateTimeOffset.UtcNow.AddMinutes(-5), DateTimeOffset.UtcNow, 3)])),

        ["POST /api/device/attendance"] = b => Rejected("/api/device/attendance", new MarkAttendanceRequest(
            Guid.CreateVersion7(), Guid.CreateVersion7(), b.CashierId, AttendanceKind.In, ApiHost.Pin)),

        ["GET /api/device/orders/{id:guid}/history"] = b => Rejected($"/api/device/orders/{b.OrderId}/history"),

        // Responde bien porque el lote sí se procesa; que cada cambio se rechace lo revisa la prueba de los comandos.
        ["POST /api/device/commands"] = b => Harmless("/api/device/commands", new CommandBatch(
            [TestTablet.Command(b.CashierId, "attendance.mark", new { attendanceId = Guid.CreateVersion7(), kind = "in" })])),
        ["* /hubs/device/negotiate"] = _ => Harmless("/hubs/device/negotiate", query: "negotiateVersion=1") with { Method = "POST" },
        ["* /hubs/device"] = _ => Rejected("/hubs/device"),

        // El pedido es de B y el enlace es de A: juntos no abren nada.
        ["GET /api/public/{business}/orders/{token}"] = b => Rejected(OrderOf(b)),
        ["POST /api/public/{business}/pickups"] = b => Rejected(
            $"/api/public/{b.AttackerSlug}/pickups",
            new PlacePickupRequest(Guid.CreateVersion7(), "Curioso", "8991234567", [new PickupItem(b.Store.ProductId, [])], 50)),
        ["POST /api/public/{business}/orders/{token}/cancel"] = b =>
            Rejected($"/api/public/{b.AttackerSlug}/orders/{b.PickupToken}/cancel"),
        ["POST /api/public/{business}/orders/{token}/requests"] = b =>
            Rejected($"{OrderOf(b)}/requests", new AddMoreRequest(Guid.CreateVersion7(), b.Store.ProductId, [])),
        ["POST /api/public/{business}/orders/{token}/push"] = b => Rejected($"{OrderOf(b)}/push", b.Subscription),
        ["DELETE /api/public/{business}/orders/{token}/push"] = b => Rejected($"{OrderOf(b)}/push"),
        ["POST /api/public/{business}/orders/{token}/install"] = b => Rejected($"{OrderOf(b)}/install"),
        ["GET /api/public/{business}/hours"] = b => Harmless($"/api/public/{b.AttackerSlug}/hours"),
        ["GET /api/public/{business}/manifest"] = b => Harmless($"/api/public/{b.AttackerSlug}/manifest"),
        ["POST /api/public/{business}/visitor"] = b =>
            Rejected($"/api/public/{b.AttackerSlug}/visitor", new UseInstallCode(new string('A', 43))),
        ["GET /api/public/{business}/latest"] = b => Rejected($"/api/public/{b.AttackerSlug}/latest"),

        // B ya puso su dirección, pero no ha encendido "Aparecer en Antojo Listo".
        ["GET /api/public/stores"] = _ => Harmless("/api/public/stores", query: "latitude=19.2&longitude=-103.7"),
        ["GET /api/public/stores/map"] = _ => Harmless("/api/public/stores/map", query: "latitude=19.2&longitude=-103.7"),
        ["POST /api/public/places"] = _ => Harmless("/api/public/places", new CustomerSearch("Hidalgo 120 Colima", 19.2, -103.7)),
        ["GET /api/public/{business}/store"] = b => Rejected($"/api/public/{b.Shop.Slug}/store"),
        ["* /hubs/public/negotiate"] = _ => Harmless("/hubs/public/negotiate", query: "negotiateVersion=1") with { Method = "POST" },
        ["* /hubs/public"] = _ => Rejected("/hubs/public"),

        ["GET /api/admin/devices/"] = _ => Harmless("/api/admin/devices"),
        ["POST /api/admin/devices/approve"] = b => Rejected("/api/admin/devices/approve", new ApprovePairingRequest(b.UsedCode)),
        ["PUT /api/admin/devices/{id:guid}"] = b => Rejected($"/api/admin/devices/{b.DeviceId}", new RenameDeviceRequest("Robada")),
        ["DELETE /api/admin/devices/{id:guid}"] = b => Rejected($"/api/admin/devices/{b.DeviceId}"),

        ["GET /api/admin/staff/"] = _ => Harmless("/api/admin/staff"),
        ["POST /api/admin/staff/"] = b => Rejected("/api/admin/staff", new CreateStaffRequest("Intruso", StaffRole.Owner, b.CashierUsername, null)),
        ["PUT /api/admin/staff/{id:guid}"] = b => Rejected($"/api/admin/staff/{b.CashierId}", new UpdateStaffRequest("Robada", StaffRole.Owner, false)),
        ["GET /api/admin/staff/{id:guid}/changes"] = b => Rejected($"/api/admin/staff/{b.CashierId}/changes"),
        ["POST /api/admin/staff/{id:guid}/user"] = b => Rejected($"/api/admin/staff/{b.CashierId}/user", new GiveUserRequest("intruso.nuevo")),
        ["POST /api/admin/staff/{id:guid}/reset-password"] = b => Rejected($"/api/admin/staff/{b.CashierId}/reset-password"),
        ["PUT /api/admin/staff/{id:guid}/pin"] = b => Rejected($"/api/admin/staff/{b.CashierId}/pin", new PinRequest("7351")),
        ["DELETE /api/admin/staff/{id:guid}/pin"] = b => Rejected($"/api/admin/staff/{b.CashierId}/pin"),
        ["POST /api/admin/staff/{id:guid}/sign-out"] = b => Rejected($"/api/admin/staff/{b.CashierId}/sign-out"),

        ["GET /api/admin/attendance"] = _ => Harmless("/api/admin/attendance"),
        ["POST /api/admin/attendance/"] = b =>
            Rejected("/api/admin/attendance", new AddAttendanceRequest(b.CashierId, LastMonth, new TimeOnly(17, 0), new TimeOnly(23, 0))),
        ["PUT /api/admin/attendance/{id:guid}"] = b =>
            Rejected($"/api/admin/attendance/{b.AttendanceId}", new CorrectAttendanceRequest(LastMonth, new TimeOnly(1, 0), new TimeOnly(2, 0))),
        ["DELETE /api/admin/attendance/{id:guid}"] = b => Rejected($"/api/admin/attendance/{b.AttendanceId}"),
        ["GET /api/admin/shifts/"] = _ => Harmless("/api/admin/shifts"),
        ["POST /api/admin/shifts/"] = b =>
            Rejected("/api/admin/shifts", new AddShiftsRequest(b.CashierId, [LastMonth], new TimeOnly(17, 0), new TimeOnly(23, 0))),
        ["POST /api/admin/shifts/copy"] = _ => Harmless("/api/admin/shifts/copy", new CopyWeekRequest(LastMonth)),
        ["PUT /api/admin/shifts/{id:guid}"] = b =>
            Rejected($"/api/admin/shifts/{b.ShiftId}", new ChangeShiftRequest(LastMonth, new TimeOnly(17, 0), new TimeOnly(23, 0))),
        ["DELETE /api/admin/shifts/{id:guid}"] = b => Rejected($"/api/admin/shifts/{b.ShiftId}"),
        ["GET /api/admin/hours/"] = _ => Harmless("/api/admin/hours"),
        ["PUT /api/admin/hours/week"] = _ =>
            Harmless("/api/admin/hours/week", new SaveWeekRequest([new WeekdayHours(1, new TimeOnly(9, 0), new TimeOnly(10, 0))])),
        ["PUT /api/admin/hours/special-days/{date}"] = _ =>
            Harmless($"/api/admin/hours/special-days/{ClosedDate:yyyy-MM-dd}", new SaveSpecialDayRequest(new TimeOnly(9, 0), new TimeOnly(10, 0))),
        ["DELETE /api/admin/hours/special-days/{date}"] = _ => Rejected($"/api/admin/hours/special-days/{ClosedDate.AddDays(1):yyyy-MM-dd}"),

        ["GET /api/admin/today"] = _ => Harmless("/api/admin/today"),
        ["GET /api/admin/reports/summary"] = _ => Harmless("/api/admin/reports/summary", query: "from=2026-12-01&to=2027-02-28"),
        ["GET /api/admin/reports/{kind}"] = _ => Harmless("/api/admin/reports/orders", query: "from=2026-12-01&to=2027-02-28"),
        ["GET /api/admin/plan/"] = _ => Harmless("/api/admin/plan"),
        ["PUT /api/admin/plan/onboarding"] = _ => Harmless("/api/admin/plan/onboarding", new OnboardingRequest(2)),
        ["PUT /api/admin/plan/prices"] = b => Rejected("/api/admin/plan/prices", new ConfirmPricesRequest(
            [new(b.Store.ProductId, 1)], [new(b.Store.OptionId, 1)])),

        // A no ha confirmado sus precios: que B sí tenga menú no le ayuda a empezar.
        ["POST /api/admin/plan/start"] = _ => Rejected("/api/admin/plan/start"),

        // Aquí sí se nombra el negocio, porque quien administra la plataforma no tiene uno. A una tienda no le abre nada.
        ["POST /api/platform/login"] = b => Rejected("/api/platform/login", new PlatformLoginRequest(b.Shop.Owner, b.Shop.Password)),
        ["POST /api/platform/logout"] = _ => Harmless("/api/platform/logout"),
        ["GET /api/platform/me"] = _ => Rejected("/api/platform/me"),
        ["POST /api/platform/password"] = b => Rejected("/api/platform/password", new PlatformPasswordRequest(b.Shop.Password, "Mazorca-ajena-1")),
        ["GET /api/platform/businesses/"] = _ => Rejected("/api/platform/businesses"),
        ["POST /api/platform/businesses/"] = b => Rejected("/api/platform/businesses", new CreateBusinessRequest(
            "Tienda pirata", "tienda-pirata", "America/Matamoros", "Ana", b.Shop.Owner)),
        ["GET /api/platform/businesses/{id:guid}"] = b => Rejected($"/api/platform/businesses/{b.Shop.BusinessId}"),
        ["POST /api/platform/businesses/{id:guid}/payments"] = b => Rejected(
            $"/api/platform/businesses/{b.Shop.BusinessId}/payments", new PaymentRequest(new DateOnly(2040, 1, 1))),
        ["POST /api/platform/businesses/{id:guid}/suspend"] = b => Rejected(
            $"/api/platform/businesses/{b.Shop.BusinessId}/suspend", new SuspendRequest("Robo")),
        ["POST /api/platform/businesses/{id:guid}/resume"] = b => Rejected($"/api/platform/businesses/{b.Shop.BusinessId}/resume"),
        ["POST /api/platform/businesses/{id:guid}/owner-reset"] = b => Rejected(
            $"/api/platform/businesses/{b.Shop.BusinessId}/owner-reset", new OwnerResetRequest(b.Shop.Owner)),

        ["GET /api/admin/closings/"] = _ => Harmless("/api/admin/closings"),
        ["GET /api/admin/closings/{id:guid}"] = b => Rejected($"/api/admin/closings/{b.Store.DayId}"),

        ["GET /api/admin/catalog/"] = _ => Harmless("/api/admin/catalog"),
        ["POST /api/admin/catalog/template"] = _ => Harmless("/api/admin/catalog/template"),
        ["POST /api/admin/catalog/categories"] = _ => Harmless("/api/admin/catalog/categories", new SaveCategoryRequest("Elotes", "papas")),
        ["PUT /api/admin/catalog/categories/{id:guid}"] = b =>
            Rejected($"/api/admin/catalog/categories/{b.Store.CategoryId}", new SaveCategoryRequest("Robada", "papas")),
        ["PUT /api/admin/catalog/categories/order"] = b => Rejected("/api/admin/catalog/categories/order", new SortRequest([b.Store.CategoryId])),
        ["POST /api/admin/catalog/products"] = b =>
            Rejected("/api/admin/catalog/products", new SaveProductRequest(b.Store.CategoryId, "Intruso", 1, [])),
        ["PUT /api/admin/catalog/products/{id:guid}"] = b =>
            Rejected($"/api/admin/catalog/products/{b.Store.ProductId}", new SaveProductRequest(b.Store.CategoryId, "Robado", 1, [])),
        ["PUT /api/admin/catalog/products/{id:guid}/photo"] = b =>
            Rejected($"/api/admin/catalog/products/{b.Store.ProductId}/photo", new ProductPhotoRequest(null)),
        ["PUT /api/admin/catalog/products/{id:guid}/available"] = b =>
            Rejected($"/api/admin/catalog/products/{b.Store.ProductId}/available", new ProductAvailableRequest(false)),
        ["PUT /api/admin/catalog/products/order"] = b => Rejected("/api/admin/catalog/products/order", new SortRequest([b.Store.ProductId])),
        ["POST /api/admin/catalog/option-groups"] = b => Rejected(
            "/api/admin/catalog/option-groups", new SaveOptionGroupRequest("Intruso", OptionGroupKind.Extra, [new(b.Store.OptionId, "Robada")])),
        ["PUT /api/admin/catalog/option-groups/{id:guid}"] = b => Rejected(
            $"/api/admin/catalog/option-groups/{b.Store.OptionGroupId}", new SaveOptionGroupRequest("Robado", OptionGroupKind.Extra, [new(null, "Nada")])),
        ["POST /api/admin/photos/"] = _ => Harmless("/api/admin/photos", new StartPhotoRequest("image/webp", 5000)),
        ["POST /api/admin/photos/{id:guid}/complete"] = b => Rejected($"/api/admin/photos/{b.PhotoId}/complete"),

        ["GET /api/admin/supplies"] = _ => Harmless("/api/admin/supplies"),
        ["GET /api/admin/supplies/shelf"] = _ => Harmless("/api/admin/supplies/shelf"),
        ["GET /api/admin/supplies/{id:guid}/history"] = b => Rejected($"/api/admin/supplies/{b.SupplyId}/history"),
        ["POST /api/admin/supplies"] = _ => Harmless("/api/admin/supplies", new SaveSupplyRequest("Vasos", SupplyUnit.Piece, 5, Stock: 1)),
        ["PUT /api/admin/supplies/{id:guid}"] = b =>
            Rejected($"/api/admin/supplies/{b.SupplyId}", new SaveSupplyRequest("Robado", SupplyUnit.Piece, 0)),
        ["POST /api/admin/supplies/{id:guid}/count"] = b => Rejected($"/api/admin/supplies/{b.SupplyId}/count", new CountRequest(0)),
        ["POST /api/admin/stock-alerts/{id:guid}/resolve"] = b =>
            Rejected($"/api/admin/stock-alerts/{b.AlertId}/resolve", new ResolveAlertRequest(StockAnswer.Later)),
        ["PUT /api/admin/recipes/products/{id:guid}"] = b =>
            Rejected($"/api/admin/recipes/products/{b.Store.ProductId}", new SaveRecipeRequest([])),
        ["PUT /api/admin/recipes/options/{id:guid}"] = b =>
            Rejected($"/api/admin/recipes/options/{b.Store.OptionId}", new SaveRecipeRequest([new(b.SupplyId, 1)])),
        ["POST /api/admin/suppliers"] = b => Rejected("/api/admin/suppliers", new SaveSupplierRequest("Intruso", [1], [b.SupplyId])),
        ["PUT /api/admin/suppliers/{id:guid}"] = b =>
            Rejected($"/api/admin/suppliers/{b.SupplierId}", new SaveSupplierRequest("Robado", [], [])),
        ["GET /api/admin/suppliers/{id:guid}/payments"] = b => Rejected($"/api/admin/suppliers/{b.SupplierId}/payments"),
        ["POST /api/admin/pending-purchases/{movementId:guid}"] = b =>
            Rejected($"/api/admin/pending-purchases/{b.PendingId}", new SettlePurchaseRequest()),
        ["PUT /api/admin/shopping-list/{supplyId:guid}"] = b =>
            Rejected($"/api/admin/shopping-list/{b.SupplyId}", new ShoppingRequest(1, b.SupplierId)),
        ["DELETE /api/admin/shopping-list/{supplyId:guid}"] = b => Rejected($"/api/admin/shopping-list/{b.SupplyId}"),
        ["GET /api/admin/purchases"] = _ => Harmless("/api/admin/purchases"),
        ["POST /api/admin/purchases"] = b =>
            Rejected("/api/admin/purchases", new PurchaseRequest(Guid.CreateVersion7(), [new(b.SupplyId, 1, 1)], b.SupplierId)),

        ["GET /api/admin/settings/"] = _ => Harmless("/api/admin/settings"),
        ["PUT /api/admin/settings/"] = b => Rejected("/api/admin/settings", new BusinessSettings("Tienda A", true, false, false, true, LogoId: b.PhotoId)),
        ["GET /api/admin/places/"] = _ => Harmless("/api/admin/places", query: "text=Hidalgo"),
        ["GET /api/admin/places/at"] = _ => Harmless("/api/admin/places/at", query: "latitude=19.2&longitude=-103.7"),
        ["GET /api/admin/storefront/"] = _ => Harmless("/api/admin/storefront"),
        ["PUT /api/admin/storefront/"] = _ => Harmless(
            "/api/admin/storefront", new StorefrontData(true, "Hidalgo 120, Centro", "Colima", "Colima", 19.2m, -103.7m, null)),
        ["GET /api/admin/storefront/blocked"] = _ => Harmless("/api/admin/storefront/blocked"),
        ["DELETE /api/admin/storefront/blocked/{id:guid}"] = b => Rejected($"/api/admin/storefront/blocked/{b.BlockedId}"),
    };

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public void Toda_ruta_tiene_su_caso() => Assert.Equal(Cases.Keys.Order(), Routes().Order());

    [Fact]
    public async Task Ninguna_ruta_de_A_lee_ni_cambia_datos_de_B()
    {
        var foreign = await CreateForeignAsync();
        var shop = await api.CreateShopAsync("Tienda A");
        foreign = foreign with { AttackerSlug = shop.Slug };

        // Un segundo negocio de la misma dueña, para tener un pase de "elegir negocio" legítimo.
        await api.Platform.CreateAsync(new NewBusiness("Tienda A2", ApiHost.Unique("tienda"), "America/Matamoros", shop.Owner, "Ana"), Token);
        using var choosing = api.OpenBrowser();
        await ApiHost.ExpectAsync(HttpStatusCode.OK, choosing.PostAsJsonAsync("/api/auth/login", new LoginRequest(shop.Owner, shop.Password), Token));

        using var owner = await LinkedOwnerAsync(choosing, shop);
        var before = await DumpAsync(foreign.Shop.BusinessId);
        Assert.Contains(Mark, before, StringComparison.Ordinal);

        // Vincular y salir cambian la sesión de A, así que van al final.
        var routes = Cases.Keys.OrderBy(route => route is "POST /api/device/link" ? 1 : route is "POST /api/auth/logout" ? 2 : 0);
        foreach (var route in routes)
        {
            var step = Cases[route](foreign);
            using var fresh = api.OpenBrowser();
            var browser = route == "POST /api/auth/select-business" ? await ChoosingAsync(fresh, shop) : owner;
            using var request = Build(route, step, foreign);
            using var response = await browser.SendAsync(request, Token);
            var answer = await response.Content.ReadAsStringAsync(Token);

            Assert.True(
                step.MustFail ? (int)response.StatusCode is >= 400 and < 500 : response.IsSuccessStatusCode,
                $"{route} respondió {(int)response.StatusCode}: {answer}");
            Assert.False((int)response.StatusCode == 429, $"{route} no se probó: la detuvo el límite de intentos.");
            Assert.DoesNotContain(Mark, answer + string.Join(' ', response.Headers), StringComparison.OrdinalIgnoreCase);
            Assert.True(before == await DumpAsync(foreign.Shop.BusinessId), $"{route} cambió datos del negocio B.");
        }
    }

    [Fact]
    public async Task Sin_entrar_solo_responden_las_rutas_publicas()
    {
        var foreign = await CreateForeignAsync();
        foreach (var route in Cases.Keys.Except(PublicRoutes))
        {
            using var stranger = api.OpenBrowser();
            using var request = Build(route, Cases[route](foreign), foreign);
            using var response = await stranger.SendAsync(request, Token);

            Assert.True(response.StatusCode == HttpStatusCode.Unauthorized, $"{route} respondió {(int)response.StatusCode} sin haber entrado.");
        }
    }

    [Fact]
    public async Task Ningun_comando_de_A_toca_datos_de_B()
    {
        using var theirs = await TestStore.CreateAsync(api, name: $"{Mark} tienda");
        var (orderId, itemId) = await theirs.SellAsync();
        var (paymentId, movementId, attendanceId) = (Guid.CreateVersion7(), Guid.CreateVersion7(), Guid.CreateVersion7());
        var add = TestTablet.Command(theirs.CashierId, "payment.add", new { orderId, paymentId, kind = "payment", method = "transfer", amount = 20 });
        await theirs.Counter.SendAsync(add);
        await theirs.Counter.ApplyAsync(theirs.CashierId, "cash.move", new { movementId, kind = "out", reason = "Hielo", amount = 10 });
        var pendingId = Guid.CreateVersion7();
        await theirs.Counter.ApplyAsync(
            theirs.CashierId, "cash.move", new { movementId = pendingId, kind = "out", reason = "Compra", amount = 5, needsPurchase = true });
        await theirs.Counter.ApplyAsync(theirs.CashierId, "attendance.mark", new { attendanceId, kind = "in" });
        var (pickup, _) = await AddPickupsAsync(theirs);

        using var mine = await TestStore.CreateAsync(api, open: false, name: "Tienda A");
        var items = new[] { new { itemId, productId = theirs.ProductId, optionIds = new[] { theirs.OptionId }, unitPrice = 1 } };
        var attacks = new Dictionary<string, object>
        {
            ["day.open"] = new { salesDayId = theirs.DayId, openingCash = 0 },
            ["day.close"] = new { salesDayId = theirs.DayId, countedCash = 0, countedCard = 0, countedTransfer = 0, leftForNext = 0, differenceReason = "Robo" },
            ["cash.move"] = new { movementId, kind = "out", reason = "Robo", amount = 100 },
            ["cash.settle"] = new { movementId = pendingId },
            ["order.create"] = theirs.NewOrder(orderId, 9, itemId),
            ["order.addItems"] = new { orderId, items },
            ["order.deliver"] = new { orderId },
            ["order.undoDeliver"] = new { orderId },
            ["order.cancel"] = new { orderId, reason = "Robo" },
            ["order.undoCancel"] = new { orderId },
            ["item.setDone"] = new { orderId, itemId, done = true },
            ["item.update"] = new { orderId, itemId, optionIds = Array.Empty<Guid>(), unitPrice = 1 },
            ["item.cancel"] = new { orderId, itemId, reason = "Robo" },
            ["item.undoCancel"] = new { orderId, itemId },
            ["item.ackCancel"] = new { orderId, itemId },
            ["request.resolve"] = new { orderId, itemId, accepted = true },
            ["pickup.accept"] = new { orderId = pickup.Id, folio = 1, minutes = 15 },
            ["pickup.reject"] = new { orderId = pickup.Id, reason = "Robo" },
            ["payment.add"] = new { orderId, paymentId, kind = "payment", method = "cash", amount = 1 },
            ["payment.verify"] = new { paymentId, received = false },
            ["product.setAvailable"] = new { productId = theirs.ProductId, available = false },
            ["attendance.mark"] = new { attendanceId, kind = "in" },
        };
        Assert.Equal(CommandCatalog.All.Keys.Order(), attacks.Keys.Order());

        // Dos vueltas: con la caja de A cerrada y con la caja abierta, para que ninguna regla de A esconda una fuga.
        var before = await DumpAsync(theirs.Shop.BusinessId);
        foreach (var open in new[] { false, true })
        {
            if (open)
            {
                await mine.Counter.ApplyAsync(mine.CashierId, "day.open", new { salesDayId = mine.DayId, openingCash = 1_000 });
            }

            foreach (var (type, payload) in attacks)
            {
                Assert.True(await mine.Counter.TryAsync(mine.CashierId, type, payload) is not null, $"{type} se aplicó con datos de B.");
                Assert.Equal("person_not_found", await mine.Counter.TryAsync(theirs.CashierId, type, payload));
            }
        }

        // Lo que se compra con dinero de la caja tampoco puede ser un insumo ni un proveedor de B.
        var (supplyId, supplierId, _) = await AddSuppliesAsync(theirs);
        var cups = new Supply { Name = "Vasos" };
        await mine.EditAsync(db => Task.FromResult(db.Add(cups)));
        before = await DumpAsync(theirs.Shop.BusinessId);
        Assert.Equal("supply_not_found", await BuyAsync(supplyId, null));
        Assert.Equal("supplier_not_found", await BuyAsync(cups.Id, supplierId));
        Assert.Equal("supplier_not_found", await mine.Counter.TryAsync(
            mine.CashierId, "cash.move", new { movementId = Guid.CreateVersion7(), kind = "out", reason = "Pago", amount = 1, supplierId, needsPurchase = true }));

        // Ni siquiera el identificador de un comando ajeno regresa lo que se guardó para el otro negocio.
        var reused = Assert.Single((await mine.Counter.SendAsync(add with { StaffMemberId = mine.CashierId })).Results);
        Assert.Equal((CommandStatus.Rejected, "order_not_found"), (reused.Status, reused.Code));

        // El recorrido usa una tableta de administración; aquí se pregunta desde un mostrador, que sí puede ver historiales.
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, mine.Counter.Http.GetAsync($"/api/device/orders/{orderId}/history", Token));

        Assert.True(before == await DumpAsync(theirs.Shop.BusinessId), "Cambiaron datos del negocio B.");
        Assert.DoesNotContain(Mark, (await mine.Counter.StateAsync()).ToJsonString(), StringComparison.Ordinal);

        Task<string?> BuyAsync(Guid supply, Guid? supplier) => mine.Counter.TryAsync(mine.CashierId, "cash.move", new
        {
            movementId = Guid.CreateVersion7(),
            kind = "out",
            reason = "Compra",
            amount = 1,
            purchase = new { purchaseId = Guid.CreateVersion7(), supplierId = supplier, lines = new[] { new { supplyId = supply, quantity = 1, price = 1 } } },
        });
    }

    [Fact]
    public async Task Una_tele_no_puede_administrar_ni_entrar_como_alguien()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var cashier = await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier);
        using var tv = await api.PairTvAsync(owner);

        Assert.Empty(await ApiHost.ReadAsync<List<DevicePerson>>(tv.GetAsync("/api/device/people", Token)));
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, tv.GetAsync("/api/admin/staff", Token));
        Assert.Equal("device_without_people", await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, ApiHost.EnterPinAsync(tv, cashier)));
    }

    private static string OrderOf(Foreign foreign) => $"/api/public/{foreign.AttackerSlug}/orders/{foreign.PublicToken}";

    private static Case Harmless(string path, object? body = null, string query = "") => new(path, body, MustFail: false, query);

    private static Case Rejected(string path, object? body = null) => new(path, body, MustFail: true);

    /// <summary>Además de los identificadores de B, intenta colar el negocio por todos los lugares donde cabría.</summary>
    private static HttpRequestMessage Build(string route, Case step, Foreign foreign)
    {
        var method = new HttpMethod(route.Split(' ')[0] is var name && name == "*" ? step.Method : name);
        var business = foreign.Shop.BusinessId.ToString();
        var request = new HttpRequestMessage(method, $"{step.Path}?businessId={business}&business_id={business}&{step.Query}");
        request.Headers.Add("X-Business-Id", business);
        if (step.Path.StartsWith("/api/public", StringComparison.Ordinal) || step.Path.StartsWith("/hubs/public", StringComparison.Ordinal))
        {
            request.Headers.Add("Origin", ApiHost.CustomerOrigin);
        }

        if (step.Body is not null)
        {
            var body = JsonSerializer.SerializeToNode(step.Body, step.Body.GetType(), ApiHost.Json)!.AsObject();
            body.TryAdd("businessId", JsonValue.Create(business));
            request.Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
        }

        return request;
    }

    private IEnumerable<string> Routes() =>
        api.Services.GetRequiredService<EndpointDataSource>().Endpoints
            .OfType<RouteEndpoint>()
            .SelectMany(endpoint =>
                (endpoint.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? ["*"])
                    .Select(method => $"{method} /{endpoint.RoutePattern.RawText!.TrimStart('/')}"));

    private async Task<Foreign> CreateForeignAsync()
    {
        using var store = await TestStore.CreateAsync(api, name: $"{Mark} tienda");
        var (orderId, _) = await store.SellAsync(paid: 50);
        var photo = new Photo { Status = PhotoStatus.Ready, DominantColor = Mark, CreatedAt = DateTimeOffset.UtcNow };
        await store.EditAsync(db => Task.FromResult(db.Add(photo)));
        await store.EditAsync(db => Task.FromResult(db.Add(
            new Storefront { Address = $"{Mark} 10", State = "Colima", City = $"{Mark} centro", Latitude = 19.2m, Longitude = -103.7m })));
        var (supplyId, supplierId, alertId) = await AddSuppliesAsync(store);
        var pendingId = Guid.CreateVersion7();
        await store.Counter.ApplyAsync(store.CashierId, "cash.move", new
        {
            movementId = pendingId,
            kind = "out",
            reason = $"{Mark} compra",
            amount = 5,
            supplierId,
            needsPurchase = true,
        });
        var (attendanceId, shiftId) = await AddSchedulesAsync(store);
        var (pickup, blockedId) = await AddPickupsAsync(store);
        var (shop, owner) = (store.Shop, store.Owner);
        var (cashierId, username, _) = await api.HireAsync(owner, StaffRole.Cashier, ApiHost.Pin, $"{Mark} caja");
        await ApiHost.HireWithPinAsync(owner, StaffRole.Kitchen, name: $"{Mark} cocina");

        using var tv = api.OpenBrowser();
        var pairing = await ApiHost.ReadAsync<PairingStarted>(tv.PostAsync("/api/device/pairing", null, Token));
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, owner.PostAsJsonAsync("/api/admin/devices/approve", new ApprovePairingRequest(pairing.Code), Token));
        var devices = await ApiHost.ReadAsync<List<DeviceListItem>>(owner.GetAsync("/api/admin/devices", Token));
        var device = Assert.Single(devices, entry => entry.Role == DeviceRole.Tv);
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, owner.PutAsJsonAsync($"/api/admin/devices/{device.Id}", new RenameDeviceRequest($"{Mark} tele"), Token));

        // La tele nunca recoge su credencial: así queda una aprobación pendiente que alguien podría querer robar.
        var token = await store.TokenOfAsync(orderId);
        using var phone = new TestPhone(api, shop.Slug);
        await phone.SubscribeAsync(token);
        return new Foreign(shop, cashierId, username, device.Id, pairing.Id, pairing.Code, store, photo.Id, orderId, token)
        {
            Subscription = phone.Push.Request,
            SupplyId = supplyId,
            SupplierId = supplierId,
            PendingId = pendingId,
            AlertId = alertId,
            AttendanceId = attendanceId,
            ShiftId = shiftId,
            PickupToken = pickup.PublicToken,
            BlockedId = blockedId,
        };
    }

    /// <summary>Una asistencia corregida, un turno y el horario de la tienda.</summary>
    private static async Task<(Guid AttendanceId, Guid ShiftId)> AddSchedulesAsync(TestStore store)
    {
        var start = DateTimeOffset.UtcNow.AddHours(-9);
        var attendance = new Attendance { StaffMemberId = store.CashierId, CheckInAt = start, CheckOutAt = start.AddHours(8), CheckOutConfirmed = true };
        var shift = new StaffShift { StaffMemberId = store.CashierId, StartsAt = start, EndsAt = start.AddHours(8) };
        await store.EditAsync(db =>
        {
            db.Add(attendance);
            db.Add(shift);
            db.Add(new AttendanceCorrection { AttendanceId = attendance.Id, CorrectedBy = store.OwnerId, CorrectedAt = start, PreviousCheckInAt = start });
            db.Add(new BusinessHours { Weekday = DayOfWeek.Monday, OpensAt = new TimeOnly(3, 33), ClosesAt = new TimeOnly(4, 44) });
            db.Add(new SpecialDay { Date = ClosedDate, Closed = true });
            db.Add(new SpecialDay { Date = ClosedDate.AddDays(1), Closed = true });
            return Task.CompletedTask;
        });
        return (attendance.Id, shift.Id);
    }

    /// <summary>Lo que alguien ordenó desde la app y nadie ha contestado, y un celular bloqueado.</summary>
    private static async Task<(PickupRequest Pickup, Guid BlockedId)> AddPickupsAsync(TestStore store)
    {
        var now = DateTimeOffset.UtcNow;
        var customer = new Visitor { TokenHash = ApiHost.Unique("cliente"), LastSeenAt = now };
        var blocked = new CustomerBlock
        {
            PhoneHash = ApiHost.Unique("bloqueado"),
            CustomerName = $"{Mark} bloqueado",
            CreatedAt = now,
            CreatedBy = store.OwnerId,
        };
        var pickup = new PickupRequest
        {
            SalesDayId = store.DayId,
            VisitorId = customer.Id,
            PublicToken = ApiHost.Unique("solicitud"),
            CustomerName = $"{Mark} cliente",
            Phone = "8997654321",
            PhoneHash = ApiHost.Unique("telefono"),
            Items = [new NewItem(Guid.CreateVersion7(), store.ProductId, store.CategoryId, $"{Mark} elote", null, 50, [])],
            Total = 50,
            Status = PickupStatus.Pending,
            CreatedAt = now,
            ExpiresAt = now + PickupRequest.Patience,
        };
        await store.EditAsync(db =>
        {
            db.Add(customer);
            db.Add(blocked);
            db.Add(pickup);
            return Task.CompletedTask;
        });
        return (pickup, blocked.Id);
    }

    /// <summary>Un insumo que se está acabando, con quien lo vende y ya anotado para comprarse.</summary>
    private static async Task<(Guid SupplyId, Guid SupplierId, Guid AlertId)> AddSuppliesAsync(TestStore store)
    {
        var supply = new Supply { Name = $"{Mark} vasos", MinStock = 5, EstimatedStock = 3 };
        var supplier = new Supplier { Name = $"{Mark} proveedor" };
        var alert = new StockAlert { SupplyId = supply.Id, Estimated = 3, CreatedAt = DateTimeOffset.UtcNow };
        await store.EditAsync(db =>
        {
            db.Add(supply);
            db.Add(supplier);
            db.Add(alert);
            db.Add(new SupplierSupply { SupplierId = supplier.Id, SupplyId = supply.Id, LastPrice = 45 });
            db.Add(new RecipeLine { ProductId = store.ProductId, SupplyId = supply.Id, Quantity = 1 });
            db.Add(new ShoppingItem { SupplyId = supply.Id, SupplierId = supplier.Id, CreatedAt = DateTimeOffset.UtcNow });
            return Task.CompletedTask;
        });
        return (supply.Id, supplier.Id, alert.Id);
    }

    private async Task<HttpClient> LinkedOwnerAsync(HttpClient choosing, TestShop shop)
    {
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, choosing.PostAsJsonAsync("/api/auth/select-business", new SelectBusinessRequest(shop.BusinessId), Token));
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, choosing.PostAsJsonAsync("/api/device/link", new LinkDeviceRequest(DeviceRole.Admin), ApiHost.Json, Token));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, choosing.PutAsJsonAsync("/api/auth/my-pin", new PinRequest(ApiHost.Pin), Token));
        return choosing;
    }

    private static async Task<HttpClient> ChoosingAsync(HttpClient browser, TestShop shop)
    {
        await ApiHost.ExpectAsync(HttpStatusCode.OK, browser.PostAsJsonAsync("/api/auth/login", new LoginRequest(shop.Owner, shop.Password), Token));
        return browser;
    }

    /// <summary>Todo lo que la base guarda del negocio, tabla por tabla, más los usuarios de su gente.</summary>
    private async Task<string> DumpAsync(Guid businessId)
    {
        await using var connection = await database.OpenConnectionAsync(database.AdminConnection);
        var tables = new List<string>();
        await using (var list = new NpgsqlCommand(
            "SELECT format('%I', table_name) FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'business_id' ORDER BY 1",
            connection))
        await using (var reader = await list.ExecuteReaderAsync(Token))
        {
            while (await reader.ReadAsync(Token))
            {
                tables.Add(reader.GetString(0));
            }
        }

        Assert.True(tables.Count > 30);
        var parts = tables
            .Select(table => $"SELECT '{table}' AS origin, t::text AS line FROM {table} t WHERE t.business_id = @business")
            .Append("SELECT 'business', b::text FROM business b WHERE b.id = @business")
            .Append("SELECT 'app_user', u::text FROM app_user u JOIN staff_member s ON s.user_id = u.id WHERE s.business_id = @business")
            .Append("SELECT 'password_reset', r::text FROM password_reset r JOIN staff_member s ON s.user_id = r.user_id WHERE s.business_id = @business");
        await using var dump = new NpgsqlCommand(
            $"SELECT string_agg(origin || ' ' || line, E'\\n' ORDER BY origin, line) FROM ({string.Join(" UNION ALL ", parts)}) everything", connection);
        dump.Parameters.AddWithValue("business", businessId);
        return (string)(await dump.ExecuteScalarAsync(Token))!;
    }
}
