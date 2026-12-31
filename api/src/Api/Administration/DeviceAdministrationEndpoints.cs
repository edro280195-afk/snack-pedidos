using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Devices;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Administration;

/// <param name="Alerts">Avisa de los pedidos de la app aunque tenga la pantalla apagada.</param>
public sealed record DeviceListItem(Guid Id, string Name, DeviceRole Role, DateTimeOffset? LastSeenAt, bool IsThisDevice, bool Alerts);

public sealed record ApprovePairingRequest(string Code);

public sealed record RenameDeviceRequest(string Name);

public static class DeviceAdministrationEndpoints
{
    public static void MapDeviceAdministration(this IEndpointRouteBuilder routes)
    {
        var devices = routes.MapGroup("/api/admin/devices").RequirePermission(Permission.ManageBusiness);
        devices.MapGet("/", ListAsync);
        devices.MapPost("/approve", ApproveAsync).RequireRateLimiting(RateLimits.PairingApprove);
        devices.MapPut("/{id:guid}", RenameAsync);
        devices.MapDelete("/{id:guid}", RevokeAsync);
    }

    private static async Task<IResult> ListAsync(CurrentAccess access, AppDbContext db, CancellationToken cancellationToken)
    {
        var current = access.Device?.Id;
        return Results.Ok(await db.InTransactionAsync(
            token => db.Set<Device>()
                .Where(device => device.RevokedAt == null)
                .OrderBy(device => device.CreatedAt)
                .Select(device => new DeviceListItem(device.Id, device.Name, device.Role, device.LastSeenAt, device.Id == current, device.AlertToken != null))
                .ToListAsync(token),
            cancellationToken));
    }

    private static async Task<IResult> ApproveAsync(
        ApprovePairingRequest request, AppDbContext db, PairingService pairing, DeviceService devices, CancellationToken cancellationToken)
    {
        var code = string.Concat(request.Code.Where(char.IsAsciiDigit));
        return code.Length == 6 && await pairing.ApproveAsync(db, devices, code, cancellationToken) is not null
            ? Results.NoContent()
            : Problems.NotFound("No encontramos ese código. Revisa el que muestra la tele");
    }

    private static async Task<IResult> RenameAsync(
        Guid id, RenameDeviceRequest request, AppDbContext db, CancellationToken cancellationToken)
    {
        if (NameRules.FindProblem(request.Name, DeviceService.MaxNameLength) is { } problem)
        {
            return Problems.Invalid(problem);
        }

        var name = request.Name.Trim();
        var updated = await db.InTransactionAsync(
            token => db.Set<Device>()
                .Where(device => device.Id == id && device.RevokedAt == null)
                .ExecuteUpdateAsync(set => set.SetProperty(device => device.Name, name), token),
            cancellationToken);
        return updated == 1 ? Results.NoContent() : Problems.NotFound("No encontramos esa pantalla");
    }

    private static async Task<IResult> RevokeAsync(
        Guid id, HttpContext http, CurrentAccess access, DeviceService devices, CancellationToken cancellationToken)
    {
        if (!await devices.RevokeAsync(id, cancellationToken))
        {
            return Problems.NotFound("No encontramos esa pantalla");
        }

        if (access.Device?.Id == id)
        {
            AccessTokens.Clear(http.Response, AccessTokens.Device);
            AccessTokens.Clear(http.Response, AccessTokens.Session);
        }

        return Results.NoContent();
    }
}
