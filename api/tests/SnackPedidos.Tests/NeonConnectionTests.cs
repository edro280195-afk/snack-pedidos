using Npgsql;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Tests;

public sealed class NeonConnectionTests
{
    private const string Address = "postgresql://admin:cl%40ve%2Fsecreta@ep-algo-123-pooler.us-east-2.aws.neon.tech/tienda?sslmode=require";

    [Theory]
    [InlineData(Address)]
    [InlineData("texto antes\n\"postgresql://admin:cl%40ve%2Fsecreta@ep-algo-123.us-east-2.aws.neon.tech/tienda\"\n")]
    public void Separa_la_conexion_directa_de_la_agrupada(string text)
    {
        var (migrationsText, appText) = NeonConnection.Parse(text);
        var migrations = new NpgsqlConnectionStringBuilder(migrationsText);
        var app = new NpgsqlConnectionStringBuilder(appText);

        Assert.Equal("ep-algo-123.us-east-2.aws.neon.tech", migrations.Host);
        Assert.Equal("ep-algo-123-pooler.us-east-2.aws.neon.tech", app.Host);
        Assert.Equal(("admin", "cl@ve/secreta", "tienda"), (migrations.Username, migrations.Password, migrations.Database));
        Assert.Equal(("app_runtime", "tienda", SslMode.VerifyFull), (app.Username, app.Database, app.SslMode));
        Assert.NotEqual(migrations.Password, app.Password);
        Assert.Equal(64, app.Password!.Length);
    }

    [Fact]
    public void Repetir_conserva_la_contrasena_del_rol()
    {
        var (_, app) = NeonConnection.Parse(Address, "ya-existente");

        Assert.Equal("ya-existente", new NpgsqlConnectionStringBuilder(app).Password);
    }

    [Theory]
    [InlineData("nada util clave123")]
    [InlineData("postgresql://admin-clave123@servidor.neon.tech/x")]
    [InlineData("postgresql://admin:clave123@localhost/x")]
    public void Los_errores_nunca_muestran_la_conexion(string text)
    {
        var error = Assert.Throws<InvalidOperationException>(() => NeonConnection.Parse(text));

        Assert.DoesNotContain("clave123", error.ToString(), StringComparison.Ordinal);
    }
}
