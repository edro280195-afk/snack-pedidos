namespace SnackPedidos.Api.Configuration;

/// <summary>Errores con texto listo para mostrarse y un código para que la app decida qué hacer.</summary>
public static class Problems
{
    public const string CodeKey = "code";

    public static IResult Invalid(string message, string code = "invalid") => Create(StatusCodes.Status400BadRequest, code, message);

    public static IResult Unauthorized(string code, string message) => Create(StatusCodes.Status401Unauthorized, code, message);

    public static IResult Forbidden(string code, string message) => Create(StatusCodes.Status403Forbidden, code, message);

    public static IResult NotFound(string message) => Create(StatusCodes.Status404NotFound, "not_found", message);

    public static IResult Conflict(string code, string message) => Create(StatusCodes.Status409Conflict, code, message);

    public static IResult TooManyAttempts(string message) => Create(StatusCodes.Status429TooManyRequests, "too_many_attempts", message);

    /// <summary>Falló un servicio de fuera. Lo demás sigue funcionando.</summary>
    public static IResult Unavailable(string message) => Create(StatusCodes.Status503ServiceUnavailable, "unavailable", message);

    private static IResult Create(int status, string code, string message) =>
        Results.Problem(title: message, statusCode: status, extensions: new Dictionary<string, object?> { [CodeKey] = code });
}
