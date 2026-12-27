using SnackPedidos.Infrastructure.Access;

namespace SnackPedidos.Api.Access;

/// <summary>
/// Cómo viajan las credenciales. En el navegador van en cookies que el código de la página no puede leer. La app
/// instalada vive en otra dirección y su navegador no guardaría esas cookies: las lleva en encabezados y las guarda en
/// el almacén seguro de la tableta. Nunca se mezclan: a la app instalada no se le aceptan cookies, y así otra página
/// abierta en la misma dirección no puede usar la sesión de nadie.
/// </summary>
public static class AccessTokens
{
    public const string Session = "al_session";
    public const string Device = "al_device";
    public const string BusinessChoice = "al_choice";

    /// <summary>Lo que recibe la app instalada cuando debe olvidar una credencial.</summary>
    public const string Forgotten = "-";

    /// <summary>El navegador solo deja leer los encabezados que la API declara.</summary>
    public static readonly string[] Headers = [HeaderOf(Session), HeaderOf(Device), HeaderOf(BusinessChoice)];

    // Los navegadores no aceptan más de 400 días. Se renueva cada vez que el equipo abre la app.
    private static readonly TimeSpan DeviceAge = TimeSpan.FromDays(400);

    public static bool ComesFromInstalledApp(HttpRequest request) => InstalledApp.Is(request.Headers.Origin);

    public static string? Read(HttpRequest request, string name) =>
        ComesFromInstalledApp(request) ? request.Headers[HeaderOf(name)] : request.Cookies[name];

    public static void SetSession(HttpResponse response, string token, TimeSpan? age) => Set(response, Session, token, age);

    public static void SetDevice(HttpResponse response, string token) => Set(response, Device, token, DeviceAge);

    public static void SetBusinessChoice(HttpResponse response, string token, TimeSpan age) => Set(response, BusinessChoice, token, age);

    public static void Clear(HttpResponse response, string name)
    {
        if (ComesFromInstalledApp(response.HttpContext.Request))
        {
            response.Headers[HeaderOf(name)] = Forgotten;
            return;
        }

        response.Cookies.Delete(name, Options(null));
    }

    public static string HeaderOf(string name) => name switch
    {
        Session => "X-Session-Token",
        Device => "X-Device-Token",
        BusinessChoice => "X-Choice-Token",
        _ => throw new ArgumentOutOfRangeException(nameof(name), name, "No es una credencial."),
    };

    private static void Set(HttpResponse response, string name, string token, TimeSpan? age)
    {
        if (ComesFromInstalledApp(response.HttpContext.Request))
        {
            response.Headers[HeaderOf(name)] = token;
            return;
        }

        response.Cookies.Append(name, token, Options(age));
    }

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
