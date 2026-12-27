using System.Diagnostics.CodeAnalysis;

namespace SnackPedidos.Infrastructure.Push;

/// <summary>
/// Quienes reparten avisos en los navegadores. La dirección la manda el celular del cliente: sin esta lista, cualquiera
/// podría usar el servidor para llamar a otra parte.
/// </summary>
public static class PushServices
{
    private const int MaxLength = 2048;

    private static readonly string[] Hosts = ["fcm.googleapis.com", "jmt17.google.com", "web.push.apple.com", "updates.push.services.mozilla.com"];
    private static readonly string[] Families = [".push.apple.com", ".push.services.mozilla.com", ".notify.windows.com"];

    public static bool IsKnown(string? endpoint, [NotNullWhen(true)] out Uri? address)
    {
        address = null;
        if (endpoint is not { Length: <= MaxLength } || !Uri.TryCreate(endpoint, UriKind.Absolute, out var found)
            || found.Scheme != Uri.UriSchemeHttps || !found.IsDefaultPort || found.UserInfo.Length > 0)
        {
            return false;
        }

        if (!Hosts.Contains(found.IdnHost, StringComparer.OrdinalIgnoreCase)
            && !Families.Any(family => found.IdnHost.EndsWith(family, StringComparison.OrdinalIgnoreCase)))
        {
            return false;
        }

        address = found;
        return true;
    }
}
