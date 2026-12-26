using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Npgsql;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Health;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Tests;

public sealed class ApiStartupTests(DatabaseFixture database)
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Con_la_base_lista_responde_ok()
    {
        await using var api = CreateApi(database.AppConnection);
        using var client = api.CreateClient();

        Assert.Equal("ok", (await client.GetFromJsonAsync<HealthResponse>("/health", Token))!.Status);
        Assert.Equal("ok", (await client.GetFromJsonAsync<HealthResponse>("/health/database", Token))!.Status);
    }

    [Fact]
    public async Task No_arranca_con_el_rol_administrador()
    {
        await using var api = CreateApi(database.AdminConnection);

        var error = Assert.Throws<InvalidOperationException>(() => api.CreateClient());

        Assert.Contains("app_runtime", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task No_arranca_si_faltan_migraciones()
    {
        await using (var admin = await database.OpenConnectionAsync(database.AdminConnection))
        await using (var create = new NpgsqlCommand("CREATE DATABASE sin_migrar", admin))
        {
            await create.ExecuteNonQueryAsync(Token);
        }

        await using var api = CreateApi(new NpgsqlConnectionStringBuilder(database.AppConnection) { Database = "sin_migrar" }.ConnectionString);

        var error = Assert.Throws<InvalidOperationException>(() => api.CreateClient());

        Assert.Contains("faltan migraciones", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Si_la_base_se_cae_la_api_sigue_viva_y_lo_dice()
    {
        await using var api = CreateApi("Host=127.0.0.1;Port=1;Database=x;Username=app_runtime;Password=x");
        using var client = api.CreateClient();

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health", Token)).StatusCode);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await client.GetAsync("/health/database", Token)).StatusCode);
    }

    [Fact]
    public async Task Los_errores_llegan_en_espanol()
    {
        await using var api = CreateApi(database.AppConnection);
        using var client = api.CreateClient();

        var response = await client.GetAsync("/no-existe", Token);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Contains("No lo encontramos", await response.Content.ReadAsStringAsync(Token), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Solo_las_apps_permitidas_pueden_llamar_desde_el_navegador()
    {
        await using var api = CreateApi(database.AppConnection);
        using var client = api.CreateClient();

        Assert.True(await AllowsAsync(client, "https://negocio.ejemplo.test"));
        Assert.False(await AllowsAsync(client, "https://otro.test"));
    }

    [Fact]
    public void La_configuracion_dice_todo_lo_que_falta()
    {
        var error = Assert.Throws<InvalidOperationException>(() => ApiSettings.Read(new ConfigurationBuilder().Build()));

        Assert.Contains("ConnectionStrings__App", error.Message, StringComparison.Ordinal);
        Assert.Contains("App__AllowedOrigins", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Preparar_la_base_dos_veces_no_falla()
    {
        await DatabaseSetup.PrepareAsync(database.AdminConnection, database.AppConnection, Token);

        Assert.Equal(DatabaseState.Ready, await new DatabaseProbe(database.AppConnection).CheckAsync(Token));
    }

    private static async Task<bool> AllowsAsync(HttpClient client, string origin)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/health");
        request.Headers.Add("Origin", origin);
        var response = await client.SendAsync(request, Token);
        return response.Headers.TryGetValues("Access-Control-Allow-Origin", out var values) && values.Contains(origin);
    }

    private static WebApplicationFactory<Program> CreateApi(string connection) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment("Testing");
            host.UseSetting("ConnectionStrings:App", connection);
            host.UseSetting("App:AllowedOrigins", "https://negocio.ejemplo.test");
        });
}
