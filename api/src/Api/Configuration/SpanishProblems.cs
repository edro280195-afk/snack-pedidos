namespace SnackPedidos.Api.Configuration;

/// <summary>Textos de error listos para mostrarse.</summary>
public static class SpanishProblems
{
    public static void Translate(ProblemDetailsContext context)
    {
        var problem = context.ProblemDetails;
        problem.Title = problem.Status switch
        {
            StatusCodes.Status400BadRequest => "Revisa los datos",
            StatusCodes.Status401Unauthorized => "Vuelve a entrar",
            StatusCodes.Status403Forbidden => "No tienes permiso",
            StatusCodes.Status404NotFound => "No lo encontramos",
            StatusCodes.Status429TooManyRequests => "Espera un momento e intenta de nuevo",
            >= 500 => "Algo falló de nuestro lado. Intenta de nuevo",
            _ => problem.Title,
        };
        problem.Type = null;
    }
}
