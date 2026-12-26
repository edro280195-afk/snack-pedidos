using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Health;

public sealed record HealthResponse(string Status);

public static class HealthEndpoint
{
    public static void MapHealth(this IEndpointRouteBuilder routes)
    {
        // Render consulta esta ruta cada pocos segundos. No toca la base para que Neon pueda descansar.
        routes.MapGet("/health", () => new HealthResponse("ok")).AllowAnonymous();

        routes.MapGet("/health/database", async (DatabaseStatus database, CancellationToken cancellationToken) =>
        {
            var state = await database.GetAsync(cancellationToken);
            var status = state switch
            {
                DatabaseState.Ready => "ok",
                DatabaseState.Unreachable => "sin respuesta",
                DatabaseState.NotPrepared => "faltan migraciones",
                _ => "rol no permitido",
            };
            return Results.Json(
                new HealthResponse(status),
                statusCode: state == DatabaseState.Ready ? StatusCodes.Status200OK : StatusCodes.Status503ServiceUnavailable);
        }).AllowAnonymous();
    }
}
