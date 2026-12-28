using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Platform;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Platform;

/// <summary>El panel de quien administra Antojo Listo: ve negocios y su plan, nunca lo que venden ni a quién.</summary>
public sealed class PanelTests(DatabaseFixture database, ApiHost api) : IClassFixture<ApiHost>
{
    private const string Panel = "/api/platform";
    private const string Businesses = $"{Panel}/businesses";

    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Entra_con_su_contrasena_temporal_y_primero_la_cambia()
    {
        var username = ApiHost.Unique("plataforma");
        var temporary = await api.Platform.CreatePlatformAdminAsync(username, Token);
        using var browser = api.OpenBrowser();
        Assert.Equal("platform_sign_in_required", await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, browser.GetAsync($"{Panel}/me", Token)));

        await ApiHost.ExpectAsync(HttpStatusCode.OK, LoginAsync(browser, username, temporary));
        Assert.True((await ApiHost.ReadAsync<PlatformMe>(browser.GetAsync($"{Panel}/me", Token))).MustChangePassword);
        Assert.Equal("password_change_required", await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, browser.GetAsync(Businesses, Token)));

        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, ChangeAsync(browser, "otra", "Mazorca-dorada-9"));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, ChangeAsync(browser, temporary, "12345678"));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ChangeAsync(browser, temporary, "Mazorca-dorada-9"));
        await ApiHost.ExpectAsync(HttpStatusCode.OK, browser.GetAsync(Businesses, Token));

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, browser.PostAsync($"{Panel}/logout", null, Token));
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, browser.GetAsync(Businesses, Token));
    }

    [Fact]
    public async Task La_sesion_dura_una_jornada_y_termina_al_cambiar_la_contrasena()
    {
        var (panel, username, password) = await OpenPanelAsync();
        using var other = api.OpenBrowser();
        await ApiHost.ExpectAsync(HttpStatusCode.OK, LoginAsync(other, username, password));
        api.Clock.Advance(TimeSpan.FromMinutes(1));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ChangeAsync(panel, password, "Mazorca-dorada-10"));
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, other.GetAsync(Businesses, Token));

        api.Clock.Advance(TimeSpan.FromHours(8.1));

        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, panel.GetAsync(Businesses, Token));
    }

    [Fact]
    public async Task Ni_un_dueno_entra_al_panel_ni_el_panel_entra_a_una_tienda()
    {
        using var store = await TestStore.CreateAsync(api);
        var (panel, username, password) = await OpenPanelAsync();

        Assert.Equal("wrong_password", await ApiHost.ExpectAsync(
            HttpStatusCode.Unauthorized, LoginAsync(store.Owner, store.Shop.Owner, store.Shop.Password)));
        foreach (var visitor in new[] { store.Owner, store.Counter.Http })
        {
            await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, visitor.GetAsync(Businesses, Token));
            await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, visitor.GetAsync($"{Businesses}/{store.Shop.BusinessId}", Token));
            await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, visitor.PostAsJsonAsync(
                $"{Businesses}/{store.Shop.BusinessId}/payments", new PaymentRequest(new DateOnly(2040, 1, 1)), Token));
        }

        foreach (var path in new[] { "/api/admin/closings", "/api/admin/today", "/api/admin/reports/summary", "/api/admin/plan", "/api/device/snapshot" })
        {
            await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, panel.GetAsync(path, Token));
        }

        // La app instalada en una tableta tampoco puede abrirlo, ni con la contraseña correcta.
        using var installed = api.OpenInstalledApp();
        await LoginAsync(installed, username, password);
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, installed.GetAsync(Businesses, Token));
    }

    [Fact]
    public async Task Da_de_alta_un_negocio_y_su_dueno_entra_a_practicar()
    {
        var (panel, username, _) = await OpenPanelAsync();
        var slug = ApiHost.Unique("tienda");
        var owner = ApiHost.Unique("duena");
        var request = new CreateBusinessRequest("Elotes Nuevos", slug, "America/Tijuana", "Eva", owner, UseTemplate: true);

        var created = await ApiHost.ReadAsync<BusinessCreated>(panel.PostAsJsonAsync(Businesses, request, Token));
        Assert.Contains("ocupado", await ReadTitleAsync(panel.PostAsJsonAsync(Businesses, request with { OwnerUsername = "otra-duena" }, Token)), StringComparison.Ordinal);
        Assert.Contains("minúsculas", await ReadTitleAsync(panel.PostAsJsonAsync(Businesses, request with { Slug = "Elotes Nuevos" }, Token)), StringComparison.Ordinal);

        using var browser = await api.SignInAsync(owner, created.TemporaryPassword!);
        Assert.True((await ApiHost.MeAsync(browser)).Business!.IsPractice);
        var detail = await ReadAsync(panel, created.Id);
        Assert.Equal((PlanStatus.Practice, "America/Tijuana", true), (detail.Summary.Plan, detail.Summary.Timezone, detail.IsPractice));
        Assert.Equal([new BusinessOwner("Eva", owner)], detail.Owners);
        var entry = Assert.Single(detail.History);
        Assert.Equal((PlatformActionKind.Created, username), (entry.Kind, entry.Actor));
        await ApiHost.ExpectAsync(HttpStatusCode.NotFound, panel.GetAsync($"{Businesses}/{Guid.CreateVersion7()}", Token));
    }

    [Fact]
    public async Task Registra_pagos_pausa_y_reactiva_y_las_pantallas_se_enteran()
    {
        using var store = await TestStore.CreateAsync(api, open: false);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, store.Owner.PostAsync("/api/admin/plan/start", null, Token));
        var (panel, username, _) = await OpenPanelAsync();
        await using var live = store.Counter.Connect();
        var heard = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        live.On<object>("changed", _ => heard.TrySetResult());
        await live.StartAsync(Token);
        var path = $"{Businesses}/{store.Shop.BusinessId}";

        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, panel.PostAsJsonAsync($"{path}/suspend", new SuspendRequest(" "), Token));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, panel.PostAsJsonAsync($"{path}/suspend", new SuspendRequest("No contesta"), Token));
        await heard.Task.WaitAsync(TimeSpan.FromSeconds(10), Token);
        Assert.Equal("plan_suspended", await store.Counter.TryAsync(
            store.CashierId, "day.open", new { salesDayId = store.DayId, openingCash = 500 }, api.Clock.GetUtcNow()));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, panel.PostAsync($"{path}/resume", null, Token));
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, panel.PostAsync($"{path}/resume", null, Token));
        Assert.Equal(PlanStatus.Trial, (await ReadAsync(panel, store.Shop.BusinessId)).Summary.Plan);

        // Si además se venció, reactivar no alcanza: hace falta el pago.
        api.Clock.Advance(TimeSpan.FromDays(30));
        using var later = await SignInAsync(username);
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, later.PostAsJsonAsync($"{path}/suspend", new SuspendRequest("Venció"), Token));
        Assert.Contains("Registra un pago", await ReadTitleAsync(later.PostAsync($"{path}/resume", null, Token)), StringComparison.Ordinal);
        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, later.PostAsJsonAsync($"{path}/payments", new PaymentRequest(new DateOnly(2020, 1, 1)), Token));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, later.PostAsJsonAsync($"{path}/payments", new PaymentRequest(new DateOnly(2040, 1, 31), 299), Token));

        var detail = await ReadAsync(later, store.Shop.BusinessId);
        Assert.Equal((PlanStatus.Active, new DateOnly(2040, 1, 31)), (detail.Summary.Plan, detail.PaidUntil));
        Assert.Equal(
            [PlatformActionKind.Paid, PlatformActionKind.Suspended, PlatformActionKind.Resumed, PlatformActionKind.Suspended, PlatformActionKind.Created],
            detail.History.Select(entry => entry.Kind));
        Assert.Equal((username, 299m, new DateOnly(2040, 1, 31)), (detail.History[0].Actor, detail.History[0].Amount, detail.History[0].CoveredUntil));
    }

    [Fact]
    public async Task Ayuda_a_un_dueno_a_entrar_con_un_enlace_de_un_solo_uso()
    {
        var shop = await api.CreateShopAsync();
        var other = await api.CreateShopAsync();
        var (panel, _, _) = await OpenPanelAsync();
        var path = $"{Businesses}/{shop.BusinessId}/owner-reset";

        await ApiHost.ExpectAsync(HttpStatusCode.BadRequest, panel.PostAsJsonAsync(path, new OwnerResetRequest(other.Owner), Token));
        var link = await ApiHost.ReadAsync<OwnerResetCreated>(panel.PostAsJsonAsync(path, new OwnerResetRequest(shop.Owner), Token));

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, api.OpenBrowser().PostAsJsonAsync(
            "/api/auth/reset-password", new ResetPasswordRequest(link.Token, "Mazorca-nueva-7"), Token));
        var entry = (await ReadAsync(panel, shop.BusinessId)).History[0];
        Assert.Equal((PlatformActionKind.OwnerReset, shop.Owner), (entry.Kind, entry.Detail));
        Assert.Contains("\"kind\":\"owner_reset\"", await panel.GetStringAsync($"{Businesses}/{shop.BusinessId}", Token), StringComparison.Ordinal);
        Assert.DoesNotContain(link.Token, entry.ToString(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task La_lista_no_dice_nada_de_pedidos_dinero_ni_clientes()
    {
        const string mark = "SECRETO-DE-LA-TIENDA";
        using var store = await TestStore.CreateAsync(api, name: mark);
        await store.SellAsync(paid: 50);
        await store.EditAsync(async db => (await db.Set<Business>().SingleAsync(Token)).Name = "Elotes Vista");
        var (panel, _, _) = await OpenPanelAsync();

        var list = await (await panel.GetAsync(Businesses, Token)).Content.ReadAsStringAsync(Token);
        var detail = await (await panel.GetAsync($"{Businesses}/{store.Shop.BusinessId}", Token)).Content.ReadAsStringAsync(Token);

        Assert.Contains("Elotes Vista", list, StringComparison.Ordinal);
        Assert.Contains("lastSeenAt", detail, StringComparison.Ordinal);
        foreach (var text in new[] { list, detail })
        {
            Assert.DoesNotContain(mark, text, StringComparison.Ordinal);
            Assert.DoesNotContain("order", text, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("customer", text, StringComparison.OrdinalIgnoreCase);
        }
    }

    /// <summary>Aunque la app se equivocara, la base no enseña la lista sin una sesión de plataforma vigente.</summary>
    [Fact]
    public async Task La_base_no_ensena_la_lista_sin_sesion_ni_deja_borrar_la_bitacora()
    {
        var shop = await api.CreateShopAsync();
        await using var connection = await database.OpenConnectionAsync(database.AppConnection);
        await using (var list = new NpgsqlCommand("SELECT count(*) FROM platform_businesses('inventada', now())", connection))
        {
            Assert.Equal(0L, await list.ExecuteScalarAsync(Token));
        }

        await using var transaction = await connection.BeginTransactionAsync(Token);
        await using (var select = new NpgsqlCommand("SELECT set_config('app.business_id', @id, true)", connection, transaction))
        {
            select.Parameters.AddWithValue("id", shop.BusinessId.ToString());
            await select.ExecuteNonQueryAsync(Token);
        }

        await using var erase = new NpgsqlCommand("DELETE FROM platform_action", connection, transaction);
        Assert.Equal(PostgresErrorCodes.InsufficientPrivilege, (await Assert.ThrowsAsync<PostgresException>(() => erase.ExecuteNonQueryAsync(Token))).SqlState);
    }

    [Fact]
    public async Task Tras_cinco_fallas_hay_que_esperar()
    {
        var (_, username, password) = await OpenPanelAsync();
        using var browser = api.OpenBrowser();
        for (var attempt = 0; attempt < 5; attempt++)
        {
            await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, LoginAsync(browser, username, "equivocada"));
        }

        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, LoginAsync(browser, username, password));
    }

    private readonly Dictionary<string, string> _passwords = [];

    private async Task<(HttpClient Panel, string Username, string Password)> OpenPanelAsync()
    {
        var username = ApiHost.Unique("plataforma");
        var temporary = await api.Platform.CreatePlatformAdminAsync(username, Token);
        var password = ApiHost.Unique("Mazorca-dorada");
        var panel = api.OpenBrowser();
        await ApiHost.ExpectAsync(HttpStatusCode.OK, LoginAsync(panel, username, temporary));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ChangeAsync(panel, temporary, password));
        _passwords[username] = password;
        return (panel, username, password);
    }

    private async Task<HttpClient> SignInAsync(string username)
    {
        var panel = api.OpenBrowser();
        await ApiHost.ExpectAsync(HttpStatusCode.OK, LoginAsync(panel, username, _passwords[username]));
        return panel;
    }

    private static Task<BusinessDetail> ReadAsync(HttpClient panel, Guid id) =>
        ApiHost.ReadAsync<BusinessDetail>(panel.GetAsync($"{Businesses}/{id}", Token));

    private static Task<HttpResponseMessage> LoginAsync(HttpClient browser, string username, string password) =>
        browser.PostAsJsonAsync($"{Panel}/login", new PlatformLoginRequest(username, password), Token);

    private static Task<HttpResponseMessage> ChangeAsync(HttpClient browser, string current, string next) =>
        browser.PostAsJsonAsync($"{Panel}/password", new PlatformPasswordRequest(current, next), Token);

    private static async Task<string> ReadTitleAsync(Task<HttpResponseMessage> request)
    {
        using var response = await request;
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        return System.Text.Json.JsonDocument.Parse(await response.Content.ReadAsStringAsync(Token)).RootElement.GetProperty("title").GetString()!;
    }
}
