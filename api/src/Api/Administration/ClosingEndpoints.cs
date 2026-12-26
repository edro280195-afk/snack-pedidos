using System.Globalization;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Access;

namespace SnackPedidos.Api.Administration;

/// <summary>Consulta de cortes. No hay ruta para cambiarlos ni borrarlos, y la base tampoco lo permite.</summary>
public static class ClosingEndpoints
{
    public const string MonthFormat = "yyyy-MM";

    public static void MapClosings(this IEndpointRouteBuilder routes)
    {
        var closings = routes.MapGroup("/api/admin/closings").RequirePermission(Permission.SeeReports);
        closings.MapGet("/", async (string? month, ClosingReader reader, CancellationToken cancellationToken) =>
        {
            DateOnly? first = null;
            if (month is not null)
            {
                if (!DateOnly.TryParseExact(month, MonthFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
                {
                    return Problems.Invalid("El mes se escribe así: 2026-12.");
                }

                first = parsed;
            }

            return Results.Ok(await reader.ReadMonthAsync(first, cancellationToken));
        });
        closings.MapGet("/{id:guid}", async (Guid id, ClosingReader reader, CancellationToken cancellationToken) =>
            await reader.ReadAsync(id, cancellationToken) is { } closing ? Results.Ok(closing) : Problems.NotFound("No encontramos ese corte"));
    }
}
