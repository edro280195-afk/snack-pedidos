namespace SnackPedidos.Api.Customers;

/// <summary>
/// El identificador anónimo de un cliente en una tienda. El navegador solo lo manda a las rutas de esa tienda, así que
/// en otra es alguien distinto y no hay forma de saber que es la misma persona.
/// </summary>
public static class VisitorCookie
{
    public const string Name = "al_visitor";

    /// <summary>Lo mismo que se guarda en la base a quien no regresa.</summary>
    public static readonly TimeSpan Age = TimeSpan.FromDays(90);

    public static string? Read(HttpRequest request) => request.Cookies[Name];

    public static void Set(HttpResponse response, string slug, string token) =>
        response.Cookies.Append(Name, token, Options(slug, Age));

    public static void Delete(HttpResponse response, string slug) =>
        response.Cookies.Append(Name, string.Empty, Options(slug, TimeSpan.Zero));

    private static CookieOptions Options(string slug, TimeSpan age) => new()
    {
        HttpOnly = true,
        Secure = true,
        SameSite = SameSiteMode.Lax,
        Path = $"/api/public/{slug}",
        MaxAge = age,
        IsEssential = true,
    };
}
