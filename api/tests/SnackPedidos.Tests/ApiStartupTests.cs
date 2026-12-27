using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.Configuration;
using Npgsql;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Health;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Tests.Support;

namespace SnackPedidos.Tests;

public sealed class ApiStartupTests(DatabaseFixture database)
{
    private static CancellationToken Token => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Con_la_base_lista_responde_ok()
    {
        await using var api = ApiHost.Create(database.AppConnection);
        using var client = api.CreateClient();

        Assert.Equal("ok", (await client.GetFromJsonAsync<HealthResponse>("/health", Token))!.Status);
        Assert.Equal("ok", (await client.GetFromJsonAsync<HealthResponse>("/health/database", Token))!.Status);
    }

    [Fact]
    public async Task No_arranca_con_el_rol_administrador()
    {
        await using var api = ApiHost.Create(database.AdminConnection);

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

        await using var api = ApiHost.Create(new NpgsqlConnectionStringBuilder(database.AppConnection) { Database = "sin_migrar" }.ConnectionString);

        var error = Assert.Throws<InvalidOperationException>(() => api.CreateClient());

        Assert.Contains("faltan migraciones", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Si_la_base_se_cae_la_api_sigue_viva_y_lo_dice()
    {
        await using var api = ApiHost.Create("Host=127.0.0.1;Port=1;Database=x;Username=app_runtime;Password=x");
        using var client = api.CreateClient();

        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health", Token)).StatusCode);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await client.GetAsync("/health/database", Token)).StatusCode);
    }

    [Fact]
    public async Task Los_errores_llegan_en_espanol()
    {
        await using var api = ApiHost.Create(database.AppConnection);
        using var client = api.CreateClient();

        var response = await client.GetAsync("/no-existe", Token);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Contains("No lo encontramos", await response.Content.ReadAsStringAsync(Token), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Solo_las_apps_permitidas_pueden_llamar_desde_el_navegador()
    {
        await using var api = ApiHost.Create(database.AppConnection);
        using var client = api.CreateClient();

        Assert.True(await AllowsAsync(client, ApiHost.AppOrigin));
        Assert.False(await AllowsAsync(client, "https://otro.test"));
    }

    /// <summary>Son dos puertas distintas: ni la página del cliente entra al negocio ni al revés.</summary>
    [Fact]
    public async Task La_pagina_del_cliente_solo_alcanza_sus_rutas()
    {
        await using var api = ApiHost.Create(database.AppConnection);
        using var client = api.CreateClient();
        const string page = "/api/public/no-existe/latest";

        Assert.True(await AllowsAsync(client, ApiHost.CustomerOrigin, page));
        Assert.False(await AllowsAsync(client, ApiHost.AppOrigin, page));
        Assert.False(await AllowsAsync(client, ApiHost.CustomerOrigin, "/api/auth/me"));

        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/logout");
        request.Headers.Add("Origin", ApiHost.CustomerOrigin);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.SendAsync(request, Token)).StatusCode);
    }

    [Fact]
    public void La_configuracion_dice_todo_lo_que_falta()
    {
        var error = Assert.Throws<InvalidOperationException>(() => ApiSettings.Read(new ConfigurationBuilder().Build()));

        Assert.Contains("ConnectionStrings__App", error.Message, StringComparison.Ordinal);
        Assert.Contains("App__AllowedOrigins", error.Message, StringComparison.Ordinal);
        Assert.Contains("App__CustomerBaseUrl", error.Message, StringComparison.Ordinal);
        Assert.Contains("Push__ContactUrl", error.Message, StringComparison.Ordinal);
        Assert.Contains("Auth__SigningKey", error.Message, StringComparison.Ordinal);
        Assert.Contains("Auth__TokenPepper", error.Message, StringComparison.Ordinal);
        Assert.Contains("Secrets__EncryptionKey", error.Message, StringComparison.Ordinal);
        Assert.Contains("R2__Endpoint", error.Message, StringComparison.Ordinal);
        Assert.Contains("R2__PublicBaseUrl", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Preparar_la_base_dos_veces_no_falla()
    {
        await DatabaseSetup.PrepareAsync(database.AdminConnection, database.AppConnection, Token);

        Assert.Equal(DatabaseState.Ready, await new DatabaseProbe(database.AppConnection).CheckAsync(Token));
    }

    private static async Task<bool> AllowsAsync(HttpClient client, string origin, string path = "/health")
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, path);
        request.Headers.Add("Origin", origin);
        var response = await client.SendAsync(request, Token);
        return response.Headers.TryGetValues("Access-Control-Allow-Origin", out var values) && values.Contains(origin);
    }
}
