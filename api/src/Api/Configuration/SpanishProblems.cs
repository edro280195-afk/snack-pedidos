namespace SnackPedidos.Api.Configuration;

/// <summary>Textos para los errores que genera el servidor por su cuenta. Los nuestros ya traen el suyo.</summary>
public static class SpanishProblems
{
    public static void Translate(ProblemDetailsContext context)
    {
        var problem = context.ProblemDetails;
        problem.Type = null;
        problem.Extensions.Remove("traceId");
        if (problem.Extensions.ContainsKey(Problems.CodeKey))
        {
            return;
        }

        problem.Detail = null;
        problem.Title = problem.Status switch
        {
            StatusCodes.Status400BadRequest or StatusCodes.Status415UnsupportedMediaType => "Revisa los datos",
            StatusCodes.Status401Unauthorized => "Vuelve a entrar",
            StatusCodes.Status403Forbidden => "No tienes permiso",
            StatusCodes.Status404NotFound or StatusCodes.Status405MethodNotAllowed => "No lo encontramos",
            StatusCodes.Status413PayloadTooLarge => "Es demasiado grande",
            StatusCodes.Status429TooManyRequests => "Espera un momento e intenta de nuevo",
            >= 500 => "Algo falló de nuestro lado. Intenta de nuevo",
            _ => problem.Title,
        };
    }
}
