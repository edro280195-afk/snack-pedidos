namespace SnackPedidos.Infrastructure.Access;

/// <summary>
/// La app instalada en una tableta. Sus archivos viven dentro del equipo, así que su dirección no es la de internet:
/// siempre es esta, en todas las tabletas y en todos los negocios.
/// </summary>
public static class InstalledApp
{
    public const string Origin = "https://localhost";

    public static bool Is(string? origin) => string.Equals(origin, Origin, StringComparison.OrdinalIgnoreCase);
}
