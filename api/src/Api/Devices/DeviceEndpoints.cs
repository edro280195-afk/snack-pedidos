using System.Text.RegularExpressions;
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

/// <param name="Token">El que Firebase le dio a la app en esa tableta.</param>
public sealed record AlertsRequest(string Token);

/// <param name="On">Falso si este servidor no puede despertar tabletas: la app sigue avisando mientras esté abierta.</param>
public sealed record AlertsAnswer(bool On);

/// <param name="Wanted">La tienda recibe pedidos por la app y aquí nadie se va a enterar con la pantalla apagada: hay que decirlo.</param>
public sealed record AlertsOffAnswer(bool Wanted);

public static partial class DeviceEndpoints
{
    [GeneratedRegex("^[A-Za-z0-9_:-]{20,1024}$")]
    private static partial Regex AlertToken { get; }

    public static void MapDevices(this IEndpointRouteBuilder routes)
    {
        var device = routes.MapGroup("/api/device");
        device.MapPost("/link", LinkAsync).RequirePermission(Permission.ManageBusiness);
        device.MapGet("/people", PeopleAsync).RequireDevice();
        device.MapPut("/alerts", TurnAlertsOnAsync).RequireDevice();
        device.MapDelete("/alerts", TurnAlertsOffAsync).RequireDevice();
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
        var (deviceId, token) = await devices.LinkAsync(request.Role, access.Device?.Id, cancellationToken);
        AccessTokens.SetDevice(http.Response, token);

        // La tableta del mostrador pasa por muchas manos: la sesión del dueño no se queda abierta ahí.
        if (request.Role == DeviceRole.Admin)
        {
            await sessions.StartAsync(
                http.Response, access.BusinessId, person.StaffMemberId, person.UserId, deviceId, remember: true, cancellationToken);
        }
        else
        {
            AccessTokens.Clear(http.Response, AccessTokens.Session);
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

        var needed = device.Role switch
        {
            DeviceRole.Counter => Permission.Sell,
            DeviceRole.Kitchen => Permission.Prepare,
            _ => Permission.SeeReports,
        };
        StaffRole[] roles =
        [
            .. Enum.GetValues<StaffRole>()
                .Where(role => RolePermissions.Allows(role, needed, CashierGrants.None)),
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

    private static async Task<IResult> TurnAlertsOnAsync(
        AlertsRequest request, CurrentAccess access, DeviceService devices, CounterCalls calls, CancellationToken cancellationToken)
    {
        if (!AlertToken.IsMatch(request.Token))
        {
            return Problems.Invalid("No se entendió el registro");
        }

        return Results.Ok(new AlertsAnswer(
            calls.IsOn && await devices.SetAlertsAsync(access.RequiredDevice.Id, request.Token, cancellationToken)));
    }

    private static async Task<AlertsOffAnswer> TurnAlertsOffAsync(
        CurrentAccess access, DeviceService devices, CounterCalls calls, AppDbContext db, CancellationToken cancellationToken)
    {
        var isCounter = await devices.SetAlertsAsync(access.RequiredDevice.Id, null, cancellationToken);
        return new AlertsOffAnswer(isCounter && calls.IsOn && await db.InTransactionAsync(
            token => db.Set<Storefront>().AnyAsync(front => front.Listed && front.TakesOrders, token), cancellationToken));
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
                AccessTokens.SetDevice(http.Response, token!);
                AccessTokens.Clear(http.Response, AccessTokens.Session);
                return Results.Ok(new PairingClaimed(true));
            default:
                return Problems.NotFound("El código venció. Pide otro");
        }
    }
}
