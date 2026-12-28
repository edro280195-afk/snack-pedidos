using System.Globalization;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Reports;
using SnackPedidos.Domain.Schedules;

namespace SnackPedidos.Api.Reports;

public static class ReportEndpoints
{
    /// <summary>Tres meses completos. Más que eso ya no se lee en una pantalla.</summary>
    private const int MaxDays = 93;

    public static void MapReports(this IEndpointRouteBuilder routes)
    {
        var admin = routes.MapGroup("/api/admin").RequirePermission(Permission.SeeReports);
        admin.MapGet("/today", (TodayReader reader, CancellationToken cancellationToken) => reader.ReadAsync(cancellationToken));
        admin.MapGet("/reports/summary", async (DateOnly? from, DateOnly? to, ReportReader reader, CancellationToken cancellationToken) =>
            FindProblem(from, to) is { } problem ? problem : Results.Ok(await reader.ReadAsync(from, to, cancellationToken)));
        admin.MapGet("/reports/{kind}", DownloadAsync);
    }

    private static async Task<IResult> DownloadAsync(
        string kind, DateOnly from, DateOnly to, HttpContext http, ReportReader reader, CancellationToken cancellationToken)
    {
        if (!ReportFiles.All.TryGetValue(kind, out var file))
        {
            return Problems.NotFound("No tenemos ese archivo");
        }

        if (FindProblem(from, to) is { } problem)
        {
            return problem;
        }

        var data = await reader.ReadDataAsync(from, to, cancellationToken);
        var table = file.Write(data, ReportCalculator.Calculate(data, reader.StoreClock), reader.StoreClock);
        var dates = from == to ? Name(from) : $"{Name(from)}-a-{Name(to)}";
        http.Response.Headers.CacheControl = "no-store";
        return Results.File(table.ToBytes(), "text/csv; charset=utf-8", $"{file.FileName}-{dates}.csv");
    }

    private static IResult? FindProblem(DateOnly? from, DateOnly? to)
    {
        if ((from is { } start && !StoreClock.IsUsable(start)) || (to is { } end && !StoreClock.IsUsable(end)))
        {
            return Problems.Invalid("Revisa las fechas.");
        }

        if (from is not { } first || to is not { } last)
        {
            return null;
        }

        return last < first ? Problems.Invalid("La fecha final va después de la inicial.")
            : last.DayNumber - first.DayNumber >= MaxDays ? Problems.Invalid("Elige hasta tres meses.")
            : null;
    }

    private static string Name(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
}
