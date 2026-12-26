using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Devices;

public sealed record LinkDeviceRequest(DeviceRole Role);

public sealed record DevicePerson(Guid Id, string Name, string? Color, bool HasPin);

public sealed record PairingClaimRequest(string Secret);

public sealed record PairingStarted(Guid Id, string Code, string Secret, DateTimeOffset ExpiresAt);

public sealed record PairingClaimed(bool Linked);

public static class DeviceEndpoints
{
    public static void MapDevices(this IEndpointRouteBuilder routes)
    {
        var device = routes.MapGroup("/api/device");
        device.MapPost("/link", LinkAsync).RequirePermission(Permission.ManageBusiness);
        device.MapGet("/people", PeopleAsync).RequireDevice();
        device.MapPost("/pairing", StartPairingAsync).AllowAnonymous().RequireRateLimiting(RateLimits.PairingStart);
        device.MapPost("/pairing/{id:guid}/claim", ClaimPairingAsync).AllowAnonymous().RequireRateLimiting(RateLimits.PairingClaim);
    }

    private static async Task<IResult> LinkAsync(
        LinkDeviceRequest request,
        HttpContext http,
        CurrentAccess access,
        DeviceService devices,
        SessionService sessions,
        CancellationToken cancellationToken)
    {
        if (request.Role == DeviceRole.Tv)
        {
            return Problems.Invalid("Una tele se vincula con el código que muestra.");
        }

        var person = access.RequiredPerson;
        if (await devices.LinkAsync(request.Role, access.Device?.Id, cancellationToken) is not var (deviceId, token))
        {
            return Problems.Conflict("counter_already_linked", "Ya tienes un Mostrador. Desvincúlalo en Pantallas para usar esta tableta");
        }

        AccessCookies.SetDevice(http.Response, token);

        // La tableta del mostrador pasa por muchas manos: la sesión del dueño no se queda abierta ahí.
        if (request.Role == DeviceRole.Admin)
        {
            await sessions.StartAsync(
                http.Response, access.BusinessId, person.StaffMemberId, person.UserId, deviceId, remember: true, cancellationToken);
        }
        else
        {
            AccessCookies.Clear(http.Response, AccessCookies.Session);
        }

        await devices.EndSessionAsync(person.SessionId, cancellationToken);
        return Results.NoContent();
    }

    private static async Task<IResult> PeopleAsync(CurrentAccess access, AppDbContext db, CancellationToken cancellationToken)
    {
        // La tele está a la vista de todos: no recibe nombres del personal.
        var device = access.RequiredDevice;
        if (device.Role == DeviceRole.Tv)
        {
            return Results.Ok(Array.Empty<DevicePerson>());
        }

        var business = access.Business!;
        var needed = device.Role switch
        {
            DeviceRole.Counter => Permission.Sell,
            DeviceRole.Kitchen => Permission.Prepare,
            _ => Permission.SeeReports,
        };
        StaffRole[] roles =
        [
            .. Enum.GetValues<StaffRole>()
                .Where(role => RolePermissions.Allows(role, needed, business.CashierCanRefund, business.CashierSeesDifference)),
        ];
        var people = await db.InTransactionAsync(
            token => db.Set<StaffMember>()
                .Where(staff => staff.Active && roles.Contains(staff.Role) && (staff.PinHash != null || staff.UserId != null))
                .OrderBy(staff => staff.CreatedAt)
                .Select(staff => new DevicePerson(staff.Id, staff.Name, staff.Color, staff.PinHash != null))
                .ToListAsync(token),
            cancellationToken);
        return Results.Ok(people);
    }

    private static async Task<IResult> StartPairingAsync(PairingService pairing, CancellationToken cancellationToken) =>
        Results.Ok(await pairing.StartAsync(cancellationToken));

    private static async Task<IResult> ClaimPairingAsync(
        Guid id, PairingClaimRequest request, HttpContext http, PairingService pairing, CancellationToken cancellationToken)
    {
        var (state, token) = await pairing.ClaimAsync(id, request.Secret, cancellationToken);
        switch (state)
        {
            case PairingState.Waiting:
                return Results.Ok(new PairingClaimed(false));
            case PairingState.Linked:
                AccessCookies.SetDevice(http.Response, token!);
                AccessCookies.Clear(http.Response, AccessCookies.Session);
                return Results.Ok(new PairingClaimed(true));
            default:
                return Problems.NotFound("El código venció. Pide otro");
        }
    }
}
