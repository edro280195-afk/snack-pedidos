using SnackPedidos.Api.Access;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;

namespace SnackPedidos.Api.Administration;

public sealed record StaffListItem(
    Guid Id,
    string Name,
    string? Color,
    StaffRole Role,
    bool Active,
    string? Username,
    bool HasPin,
    bool HasTemporaryPassword,
    bool CanRunSalesDay,
    bool IsMe);

/// <param name="CanRunSalesDay">Abrir caja y hacer corte. Solo se guarda para quien trabaja en caja.</param>
public sealed record CreateStaffRequest(string Name, StaffRole Role, string? Username, string? Pin, bool CanRunSalesDay = false);

public sealed record UpdateStaffRequest(string Name, StaffRole Role, bool Active, bool CanRunSalesDay = false);

public sealed record GiveUserRequest(string Username);

public sealed record StaffCreated(Guid Id, string? TemporaryPassword);

/// <param name="By">El dueño que lo hizo.</param>
public sealed record StaffChangeItem(Guid Id, StaffChangeKind Kind, StaffRole? OldRole, StaffRole? NewRole, string By, DateTimeOffset At);

/// <summary>Se muestra una sola vez. Después ya nadie puede consultarla.</summary>
public sealed record TemporaryPasswordResponse(string TemporaryPassword);

public static class StaffEndpoints
{
    public static void MapStaff(this IEndpointRouteBuilder routes)
    {
        var staff = routes.MapGroup("/api/admin/staff").RequirePermission(Permission.ManageBusiness).AddEndpointFilter<AnnounceChange>();

        staff.MapGet("/", async (StaffService people, CancellationToken cancellationToken) =>
            Results.Ok(await people.ListAsync(cancellationToken)));

        staff.MapPost("/", async (CreateStaffRequest request, StaffService people, CancellationToken cancellationToken) =>
            Answer(await people.CreateAsync(request, cancellationToken)));

        staff.MapPut("/{id:guid}", async (Guid id, UpdateStaffRequest request, StaffService people, CancellationToken cancellationToken) =>
            Answer(await people.UpdateAsync(id, request, cancellationToken)));

        staff.MapGet("/{id:guid}/changes", async (Guid id, StaffService people, CancellationToken cancellationToken) =>
            Answer(await people.ListChangesAsync(id, cancellationToken)));

        staff.MapPost("/{id:guid}/user", async (Guid id, GiveUserRequest request, StaffService people, CancellationToken cancellationToken) =>
            Answer(await people.GiveUserAsync(id, request.Username, cancellationToken)));

        staff.MapPost("/{id:guid}/reset-password", async (Guid id, StaffService people, CancellationToken cancellationToken) =>
            Answer(await people.ResetPasswordAsync(id, cancellationToken)));

        staff.MapPut("/{id:guid}/pin", async (Guid id, PinRequest request, StaffService people, CancellationToken cancellationToken) =>
            Answer(await people.SetPinAsync(id, request.Pin, cancellationToken)));

        staff.MapDelete("/{id:guid}/pin", async (Guid id, StaffService people, CancellationToken cancellationToken) =>
            Answer(await people.RemovePinAsync(id, cancellationToken)));

        staff.MapPost("/{id:guid}/sign-out", async (Guid id, StaffService people, CancellationToken cancellationToken) =>
            Answer(await people.SignOutAsync(id, cancellationToken)));
    }

    private static IResult Answer(StaffResult result) => result.Problem switch
    {
        StaffProblem.NotFound => Problems.NotFound("No encontramos a esa persona"),
        StaffProblem.Invalid => Problems.Invalid(result.Message!),
        StaffProblem.UsernameTaken => Problems.Conflict("username_taken", "Ese usuario ya está ocupado"),
        StaffProblem.NotAllowed => Problems.Conflict("not_possible", result.Message!),
        _ => result.Value is null ? Results.NoContent() : Results.Ok(result.Value),
    };
}
