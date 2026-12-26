using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Npgsql;

namespace SnackPedidos.Infrastructure.Persistence;

/// <summary>Convierte la dirección que entrega Neon en las dos conexiones que usa el sistema.</summary>
public static partial class NeonConnection
{
    public static (string Migrations, string App) Parse(string text, string? currentAppPassword = null)
    {
        // Los mensajes de error nunca incluyen el texto recibido: trae la contraseña.
        var match = AddressPattern().Match(text);
        if (!match.Success || !Uri.TryCreate(match.Value, UriKind.Absolute, out var address))
        {
            throw new InvalidOperationException("El archivo no contiene una dirección postgresql:// válida.");
        }

        var credentials = address.UserInfo.Split(':', 2);
        if (credentials.Length != 2 || credentials[1].Length == 0)
        {
            throw new InvalidOperationException("La dirección de la base no incluye usuario y contraseña.");
        }

        var (server, domain) = SplitHost(address.Host);
        var direct = server.EndsWith("-pooler", StringComparison.Ordinal) ? server[..^"-pooler".Length] : server;

        var migrations = new NpgsqlConnectionStringBuilder
        {
            Host = $"{direct}.{domain}",
            Port = address.IsDefaultPort || address.Port <= 0 ? 5432 : address.Port,
            Database = Uri.UnescapeDataString(address.AbsolutePath.TrimStart('/')),
            Username = Uri.UnescapeDataString(credentials[0]),
            Password = Uri.UnescapeDataString(credentials[1]),
            SslMode = SslMode.VerifyFull,
            ChannelBinding = ChannelBinding.Require,
        };

        var app = new NpgsqlConnectionStringBuilder(migrations.ConnectionString)
        {
            Host = $"{direct}-pooler.{domain}",
            Username = RowSecurity.RuntimeRole,
            Password = currentAppPassword ?? Convert.ToHexString(RandomNumberGenerator.GetBytes(32)),
            MaxPoolSize = 20,
            NoResetOnClose = true, // La conexión agrupada de Neon ya limpia entre transacciones.
        };

        return (migrations.ConnectionString, app.ConnectionString);
    }

    private static (string Server, string Domain) SplitHost(string host)
    {
        var dot = host.IndexOf('.', StringComparison.Ordinal);
        return dot > 0
            ? (host[..dot], host[(dot + 1)..])
            : throw new InvalidOperationException("La dirección de la base no parece ser de Neon.");
    }

    [GeneratedRegex("""postgres(?:ql)?://[^\s"']+""")]
    private static partial Regex AddressPattern();
}
