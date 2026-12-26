namespace SnackPedidos.Api.Access;

/// <summary>Credenciales en cookies que el código de la página no puede leer.</summary>
public static class AccessCookies
{
    public const string Session = "al_session";
    public const string Device = "al_device";
    public const string BusinessChoice = "al_choice";

    // Los navegadores no aceptan más de 400 días. Se renueva cada vez que el equipo abre la app.
    private static readonly TimeSpan DeviceAge = TimeSpan.FromDays(400);

    public static void SetSession(HttpResponse response, string token, TimeSpan? age) =>
        response.Cookies.Append(Session, token, Options(age));

    public static void SetDevice(HttpResponse response, string token) => response.Cookies.Append(Device, token, Options(DeviceAge));

    public static void SetBusinessChoice(HttpResponse response, string token, TimeSpan age) =>
        response.Cookies.Append(BusinessChoice, token, Options(age));

    public static void Clear(HttpResponse response, string name) => response.Cookies.Delete(name, Options(null));

    private static CookieOptions Options(TimeSpan? age) => new()
    {
        HttpOnly = true,
        Secure = true,
        SameSite = SameSiteMode.Lax,
        Path = "/",
        MaxAge = age,
        IsEssential = true,
    };
}
