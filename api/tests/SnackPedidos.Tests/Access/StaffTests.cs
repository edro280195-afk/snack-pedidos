using System.Net;
using System.Net.Http.Json;
using Npgsql;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Administration;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Platform;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests.Access;

public sealed class StaffTests(DatabaseFixture database, ApiHost api) : IClassFixture<ApiHost>
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData(StaffRole.Manager)]
    [InlineData(StaffRole.Cashier)]
    [InlineData(StaffRole.Kitchen)]
    public async Task Solo_un_dueno_administra_personas_equipos_y_ajustes(StaffRole role)
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var (id, username, password) = await api.HireAsync(owner, role);
        using var browser = await api.SignInAsync(username, password);

        foreach (var path in new[] { "staff", "devices", "settings" })
        {
            Assert.Equal("not_allowed", await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, browser.GetAsync($"/api/admin/{path}", Token)));
        }

        await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, UpdateAsync(browser, id, "Beto", StaffRole.Owner));
        Assert.Equal(role, (await ApiHost.MeAsync(browser)).Person!.Role);
    }

    [Fact]
    public async Task Desactivar_corta_de_inmediato_y_cambiar_el_rol_tambien()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var (id, username, password) = await api.HireAsync(owner, StaffRole.Manager);
        using var browser = await api.SignInAsync(username, password);
        Assert.Contains(Permission.SeeReports, (await ApiHost.MeAsync(browser)).Person!.Permissions);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, UpdateAsync(owner, id, "Beto", StaffRole.Kitchen));
        Assert.Equal([Permission.Prepare, Permission.CountSupplies], (await ApiHost.MeAsync(browser)).Person!.Permissions);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, UpdateAsync(owner, id, "Beto", StaffRole.Kitchen, active: false));
        Assert.Null((await ApiHost.MeAsync(browser)).Person);
        Assert.Equal(
            "no_business",
            await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, api.OpenBrowser().PostAsJsonAsync("/api/auth/login", new LoginRequest(username, password), Token)));
    }

    [Fact]
    public async Task Cada_cambio_de_permisos_dice_quien_lo_hizo()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var (secondId, username, password) = await api.HireAsync(owner, StaffRole.Owner, name: "Caro");
        using var second = await api.SignInAsync(username, password);
        var (id, _, _) = await api.HireAsync(owner, StaffRole.Cashier);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, UpdateAsync(owner, id, "Beto", StaffRole.Cashier, canRunSalesDay: true));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, UpdateAsync(second, id, "Beto", StaffRole.Manager));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, UpdateAsync(owner, id, "Beto", StaffRole.Manager, active: false));

        // Cambiar solo el nombre, o guardar igual, no es un cambio de permisos.
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, UpdateAsync(owner, id, "Alberto", StaffRole.Manager, active: false));

        var ownerName = (await ApiHost.MeAsync(owner)).Person!.Name;
        (StaffChangeKind, StaffRole?, StaffRole?, string)[] expected =
        [
            (StaffChangeKind.AccessOff, null, null, ownerName),
            (StaffChangeKind.Role, StaffRole.Cashier, StaffRole.Manager, "Caro"),
            (StaffChangeKind.SalesDayOn, null, null, ownerName),
            (StaffChangeKind.Added, null, StaffRole.Cashier, ownerName),
        ];
        Assert.Equal(expected, (await ChangesAsync(owner, id)).Select(change => (change.Kind, change.OldRole, change.NewRole, change.By)));
        Assert.Single(await ChangesAsync(owner, secondId));
    }

    [Fact]
    public async Task Si_un_cambio_no_se_permite_no_queda_escrito()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var me = (await ApiHost.MeAsync(owner)).Person!.Id;

        await ApiHost.ExpectAsync(HttpStatusCode.Conflict, UpdateAsync(owner, me, "Ana", StaffRole.Manager));

        Assert.Empty(await ChangesAsync(owner, me));
    }

    [Theory]
    [InlineData("DELETE FROM staff_change")]
    [InlineData("UPDATE staff_change SET kind = 'added'")]
    public async Task La_base_no_deja_cambiar_ni_borrar_lo_escrito(string sql)
    {
        var shop = await api.CreateShopAsync();
        await using var connection = await database.OpenConnectionAsync(database.AppConnection);
        await using var transaction = await connection.BeginTransactionAsync(Token);
        await using (var select = new NpgsqlCommand("SELECT set_config('app.business_id', @id, true)", connection, transaction))
        {
            select.Parameters.AddWithValue("id", shop.BusinessId.ToString());
            await select.ExecuteNonQueryAsync(Token);
        }

        await using var command = new NpgsqlCommand(sql, connection, transaction);
        Assert.Equal(
            PostgresErrorCodes.InsufficientPrivilege, (await Assert.ThrowsAsync<PostgresException>(() => command.ExecuteNonQueryAsync(Token))).SqlState);
    }

    [Fact]
    public async Task El_dueno_no_puede_dejar_al_negocio_sin_dueno()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var me = (await ApiHost.MeAsync(owner)).Person!.Id;

        await ApiHost.ExpectAsync(HttpStatusCode.Conflict, UpdateAsync(owner, me, "Ana", StaffRole.Manager));
        await ApiHost.ExpectAsync(HttpStatusCode.Conflict, UpdateAsync(owner, me, "Ana", StaffRole.Owner, active: false));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, UpdateAsync(owner, me, "Ana María", StaffRole.Owner));

        // Dos dueños quitándose el permiso a la vez: gana uno, nunca los dos.
        var (secondId, username, password) = await api.HireAsync(owner, StaffRole.Owner);
        using var second = await api.SignInAsync(username, password);
        await Task.WhenAll(UpdateAsync(owner, secondId, "Beto", StaffRole.Manager), UpdateAsync(second, me, "Ana", StaffRole.Manager));

        var roles = new[] { (await ApiHost.MeAsync(owner)).Person!.Role, (await ApiHost.MeAsync(second)).Person!.Role };
        Assert.Equal([StaffRole.Owner, StaffRole.Manager], roles.Order());
    }

    [Fact]
    public async Task Restablecer_da_una_contrasena_temporal_y_cierra_lo_abierto()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var (id, username, password) = await api.HireAsync(owner, StaffRole.Cashier);
        using var browser = await api.SignInAsync(username, password);

        var reset = await ApiHost.ReadAsync<TemporaryPasswordResponse>(owner.PostAsync($"/api/admin/staff/{id}/reset-password", null, Token));

        Assert.Null((await ApiHost.MeAsync(browser)).Person);
        using var again = await api.SignInAsync(username, reset.TemporaryPassword);
        Assert.True((await ApiHost.MeAsync(again)).Person!.MustChangePassword);
        Assert.True((await PeopleAsync(owner)).Single(person => person.Id == id).HasTemporaryPassword);
    }

    [Fact]
    public async Task Un_negocio_no_puede_tomar_la_cuenta_de_alguien_que_trabaja_en_otro()
    {
        var target = await api.CreateShopAsync("La de la víctima");
        var attacker = await api.CreateShopAsync("La curiosa");
        using var owner = await api.SignInAsync(attacker);

        // No puede agregarse un usuario que ya existe en la plataforma.
        var code = await ApiHost.ExpectAsync(
            HttpStatusCode.Conflict,
            owner.PostAsJsonAsync("/api/admin/staff", new CreateStaffRequest("X", StaffRole.Cashier, target.Owner, null) with { Name = "Equis" }, ApiHost.Json, Token));
        Assert.Equal("username_taken", code);
        var person = await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier);
        await ApiHost.ExpectAsync(
            HttpStatusCode.Conflict, owner.PostAsJsonAsync($"/api/admin/staff/{person}/user", new GiveUserRequest(target.Owner), Token));

        // Y aunque la plataforma lo ponga en los dos, tampoco puede cambiarle la contraseña.
        var shared = await api.Platform.CreateAsync(new NewBusiness("Compartida", ApiHost.Unique("compartida"), "America/Matamoros", target.Owner, "Víctima"), Token);
        Assert.Null(shared.TemporaryPassword);
        using var both = api.OpenBrowser();
        await ApiHost.ExpectAsync(HttpStatusCode.OK, both.PostAsJsonAsync("/api/auth/login", new LoginRequest(target.Owner, target.Password), Token));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, both.PostAsJsonAsync("/api/auth/select-business", new SelectBusinessRequest(shared.BusinessId), Token));
        var victim = (await ApiHost.MeAsync(both)).Person!.Id;
        var (_, username, password) = await api.HireAsync(both, StaffRole.Owner);
        using var partner = await api.SignInAsync(username, password);
        await ApiHost.ExpectAsync(HttpStatusCode.Conflict, partner.PostAsync($"/api/admin/staff/{victim}/reset-password", null, Token));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, UpdateAsync(partner, victim, "Víctima", StaffRole.Cashier));
        await ApiHost.ExpectAsync(HttpStatusCode.Conflict, partner.PostAsync($"/api/admin/staff/{victim}/reset-password", null, Token));
    }

    [Fact]
    public async Task Apagar_o_quitar_el_pin_saca_a_quien_entro_con_el()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        var caro = await ApiHost.HireWithPinAsync(owner, StaffRole.Cashier);
        using var tablet = await api.LinkTabletAsync(shop);

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(tablet, caro));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.DeleteAsync($"/api/admin/staff/{caro}/pin", Token));
        Assert.Null((await ApiHost.MeAsync(tablet)).Person);
        await ApiHost.ExpectAsync(HttpStatusCode.Unauthorized, ApiHost.EnterPinAsync(tablet, caro));

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.PutAsJsonAsync($"/api/admin/staff/{caro}/pin", new PinRequest("7351"), Token));
        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, ApiHost.EnterPinAsync(tablet, caro, "7351"));
        await ApiHost.ExpectAsync(
            HttpStatusCode.NoContent, owner.PutAsJsonAsync("/api/admin/settings", new BusinessSettings("Elotes", false, true, false, false), Token));
        Assert.Null((await ApiHost.MeAsync(tablet)).Person);
        Assert.Equal("pin_disabled", await ApiHost.ExpectAsync(HttpStatusCode.Forbidden, ApiHost.EnterPinAsync(tablet, caro, "7351")));
        Assert.Equal(
            new BusinessSettings("Elotes", false, true, false, false),
            (await ApiHost.ReadAsync<SettingsView>(owner.GetAsync("/api/admin/settings", Token))).Settings);
    }

    [Fact]
    public async Task Cerrar_sesiones_no_cierra_la_que_lo_pide()
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);
        using var forgotten = await api.SignInAsync(shop);
        var me = (await ApiHost.MeAsync(owner)).Person!.Id;

        await ApiHost.ExpectAsync(HttpStatusCode.NoContent, owner.PostAsync($"/api/admin/staff/{me}/sign-out", null, Token));

        Assert.NotNull((await ApiHost.MeAsync(owner)).Person);
        Assert.Null((await ApiHost.MeAsync(forgotten)).Person);
    }

    [Theory]
    [InlineData("A", null, "4826")]
    [InlineData("Beto", null, null)]
    [InlineData("Beto", "con espacio", null)]
    [InlineData("Beto", null, "1234")]
    public async Task Los_datos_se_revisan_antes_de_guardar(string name, string? username, string? pin)
    {
        var shop = await api.CreateShopAsync();
        using var owner = await api.SignInAsync(shop);

        await ApiHost.ExpectAsync(
            HttpStatusCode.BadRequest,
            owner.PostAsJsonAsync("/api/admin/staff", new CreateStaffRequest(name, StaffRole.Cashier, username, pin), ApiHost.Json, Token));

        Assert.Single(await PeopleAsync(owner));
    }

    private static Task<List<StaffListItem>> PeopleAsync(HttpClient owner) => ApiHost.ReadAsync<List<StaffListItem>>(owner.GetAsync("/api/admin/staff", Token));

    private static Task<List<StaffChangeItem>> ChangesAsync(HttpClient owner, Guid id) =>
        ApiHost.ReadAsync<List<StaffChangeItem>>(owner.GetAsync($"/api/admin/staff/{id}/changes", Token));

    private static Task<HttpResponseMessage> UpdateAsync(
        HttpClient browser, Guid id, string name, StaffRole role, bool active = true, bool canRunSalesDay = false) =>
        browser.PutAsJsonAsync($"/api/admin/staff/{id}", new UpdateStaffRequest(name, role, active, canRunSalesDay), ApiHost.Json, Token);
}
