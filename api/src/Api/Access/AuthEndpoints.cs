using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Access;

public sealed record LoginRequest(string Username, string Password, bool Remember = false);

public sealed record SelectBusinessRequest(Guid BusinessId);

public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);

public sealed record ResetPasswordRequest(string Token, string NewPassword);

public sealed record PinSignInRequest(Guid StaffMemberId, string Pin);

public sealed record PinRequest(string Pin);

/// <summary>Uno de los dos.</summary>
public sealed record ConfirmRequest(string? Pin = null, string? Password = null);

public sealed record BusinessOption(Guid Id, string Name);

/// <summary>Si trae negocios, falta elegir uno.</summary>
public sealed record LoginResponse(IReadOnlyList<BusinessOption> Businesses);

public sealed record MeBusiness(string Name, string Slug, string Timezone, bool PinEnabled);

/// <param name="Letter">Solo en un mostrador: va junto al número de los pedidos que toma sin internet.</param>
public sealed record MeDevice(Guid Id, string Name, DeviceRole Role, string? Letter);

public sealed record MePerson(
    Guid Id,
    string Name,
    string? Color,
    StaffRole Role,
    SignInMethod SignedInWith,
    bool HasUser,
    bool HasPin,
    bool MustChangePassword,
    Permission[] Permissions);

public sealed record MeResponse(MeBusiness? Business, MeDevice? Device, MePerson? Person);

public static class AuthEndpoints
{
    // Un solo texto para todo: distinguir "no existe" o "bloqueado" le diría a un extraño qué usuarios hay.
    private const string WrongPassword = "Usuario o contraseña incorrectos. Tras 5 intentos hay que esperar 15 minutos.";
    private static readonly TimeSpan ChoiceLifetime = TimeSpan.FromMinutes(5);

    public static void MapAuth(this IEndpointRouteBuilder routes)
    {
        var auth = routes.MapGroup("/api/auth");
        auth.MapGet("/me", Me).AllowAnonymous();
        auth.MapPost("/login", LoginAsync).AllowAnonymous().RequireRateLimiting(RateLimits.SignIn);
        auth.MapPost("/select-business", SelectBusinessAsync).AllowAnonymous().RequireRateLimiting(RateLimits.SignIn);
        auth.MapPost("/logout", LogoutAsync).AllowAnonymous();
        auth.MapPost("/reset-password", ResetPasswordAsync).AllowAnonymous().RequireRateLimiting(RateLimits.SignIn);
        auth.MapPost("/change-password", ChangePasswordAsync).RequirePerson(allowsTemporaryPassword: true).RequireRateLimiting(RateLimits.SignIn)
            .AddEndpointFilter<AnnounceChange>();
        auth.MapPost("/pin", PinAsync).RequireDevice().RequireRateLimiting(RateLimits.Pin);
        auth.MapPost("/confirm", ConfirmAsync).RequirePerson().RequireRateLimiting(RateLimits.Pin);
        auth.MapPut("/my-pin", SetMyPinAsync).RequirePerson().AddEndpointFilter<AnnounceChange>();
    }

    private static MeResponse Me(HttpContext http, CurrentAccess access)
    {
        // Cada visita renueva la cookie del equipo para que nunca llegue a su vencimiento.
        if (access.Device is not null && AccessTokens.Read(http.Request, AccessTokens.Device) is { } deviceToken)
        {
            AccessTokens.SetDevice(http.Response, deviceToken);
        }

        return new MeResponse(
            access.Business is { } business ? new MeBusiness(business.Name, business.Slug, business.Timezone, business.PinEnabled) : null,
            access.Device is { } device ? new MeDevice(device.Id, device.Name, device.Role, device.Letter) : null,
            access.Person is { } person
                ? new MePerson(
                    person.StaffMemberId,
                    person.Name,
                    person.Color,
                    person.Role,
                    person.Method,
                    person.HasUser,
                    person.HasPin,
                    person.MustChangePassword,
                    [.. Enum.GetValues<Permission>().Where(access.Can)])
                : null);
    }

    private static async Task<IResult> LoginAsync(
        LoginRequest request,
        HttpContext http,
        CurrentAccess access,
        PasswordService passwords,
        Memberships memberships,
        SessionService sessions,
        CredentialService credentials,
        TimeProvider clock,
        CancellationToken cancellationToken)
    {
        if (await passwords.SignInAsync(request.Username, request.Password, cancellationToken) is not { } user)
        {
            return Problems.Unauthorized("wrong_password", WrongPassword);
        }

        var options = await memberships.OfUserAsync(user.Id, cancellationToken);
        if (options.Count == 0)
        {
            return Problems.Forbidden("no_business", "Tu usuario no tiene un negocio activo");
        }

        if (access.Device is not null)
        {
            options = [.. options.Where(option => option.BusinessId == access.BusinessId)];
            if (options.Count == 0)
            {
                return Problems.Forbidden("other_business", "Este equipo es de otro negocio. Primero hay que desvincularlo");
            }
        }

        if (options is [var only])
        {
            await sessions.StartAsync(
                http.Response, only.BusinessId, only.StaffMemberId, user.Id, access.Device?.Id, request.Remember, cancellationToken);
            return Results.Ok(new LoginResponse([]));
        }

        var choice = credentials.IssueBusinessChoice(user.Id, request.Remember, clock.GetUtcNow() + ChoiceLifetime);
        AccessTokens.SetBusinessChoice(http.Response, choice, ChoiceLifetime);
        return Results.Ok(new LoginResponse([.. options.Select(option => new BusinessOption(option.BusinessId, option.BusinessName))]));
    }

    private static async Task<IResult> SelectBusinessAsync(
        SelectBusinessRequest request,
        HttpContext http,
        CurrentAccess access,
        Memberships memberships,
        SessionService sessions,
        CredentialService credentials,
        TimeProvider clock,
        CancellationToken cancellationToken)
    {
        if (credentials.ReadBusinessChoice(AccessTokens.Read(http.Request, AccessTokens.BusinessChoice), clock.GetUtcNow()) is not { } choice)
        {
            return Problems.Unauthorized("sign_in_required", "Vuelve a entrar");
        }

        // Es el único lugar donde el cliente nombra un negocio, y solo vale si el usuario trabaja ahí.
        var option = (await memberships.OfUserAsync(choice.UserId, cancellationToken))
            .Find(candidate => candidate.BusinessId == request.BusinessId);
        if (option is null || (access.Device is not null && access.BusinessId != option.BusinessId))
        {
            return Problems.NotFound("No encontramos ese negocio");
        }

        await sessions.StartAsync(
            http.Response, option.BusinessId, option.StaffMemberId, choice.UserId, access.Device?.Id, choice.Remember, cancellationToken);
        AccessTokens.Clear(http.Response, AccessTokens.BusinessChoice);
        return Results.NoContent();
    }

    private static async Task<IResult> LogoutAsync(
        HttpContext http, CurrentAccess access, AppDbContext db, TimeProvider clock, CancellationToken cancellationToken)
    {
        if (access.Person is { } person)
        {
            var now = clock.GetUtcNow();
            await db.InTransactionAsync(
                token => db.Set<UserSession>()
                    .Where(session => session.Id == person.SessionId)
                    .ExecuteUpdateAsync(set => set.SetProperty(session => session.RevokedAt, now), token),
                cancellationToken);
        }

        AccessTokens.Clear(http.Response, AccessTokens.Session);
        AccessTokens.Clear(http.Response, AccessTokens.BusinessChoice);
        return Results.NoContent();
    }

    private static async Task<IResult> ChangePasswordAsync(
        ChangePasswordRequest request,
        HttpContext http,
        CurrentAccess access,
        AppDbContext db,
        PasswordService passwords,
        SessionService sessions,
        CancellationToken cancellationToken)
    {
        var person = access.RequiredPerson;
        if (person.UserId is not { } userId)
        {
            return Problems.Forbidden("password_sign_in_required", "Entra con tu usuario y contraseña para hacer esto");
        }

        var username = await db.InTransactionAsync(
            token => db.Set<AppUser>().Where(user => user.Id == userId).Select(user => user.Username).SingleAsync(token), cancellationToken);
        if (await passwords.SignInAsync(username, request.CurrentPassword, cancellationToken) is null)
        {
            return Problems.Invalid("Tu contraseña actual no es correcta. Tras 5 intentos hay que esperar 15 minutos.", "wrong_password");
        }

        if (request.NewPassword == request.CurrentPassword)
        {
            return Problems.Invalid("Usa una contraseña distinta a la actual.");
        }

        if (PasswordRules.FindProblem(request.NewPassword, username) is { } problem)
        {
            return Problems.Invalid(problem);
        }

        await passwords.ChangeAsync(userId, request.NewPassword, isTemporary: false, cancellationToken);

        // El cambio cerró todas las sesiones, incluida esta. Se abre otra para no sacar a la persona.
        var remember = await db.InTransactionAsync(
            token => db.Set<UserSession>()
                .Where(session => session.Id == person.SessionId)
                .Select(session => session.ExpiresAt - session.CreatedAt > TimeSpan.FromDays(1))
                .SingleOrDefaultAsync(token),
            cancellationToken);
        await sessions.StartAsync(
            http.Response, access.BusinessId, person.StaffMemberId, userId, access.Device?.Id, remember, cancellationToken);
        return Results.NoContent();
    }

    private static async Task<IResult> ResetPasswordAsync(
        ResetPasswordRequest request, PasswordService passwords, CancellationToken cancellationToken)
    {
        if (await passwords.FindResetAsync(request.Token, cancellationToken) is not { } user)
        {
            return Problems.Invalid("El enlace venció o ya se usó. Pide uno nuevo.", "reset_expired");
        }

        if (PasswordRules.FindProblem(request.NewPassword, user.Username) is { } problem)
        {
            return Problems.Invalid(problem);
        }

        await passwords.ChangeAsync(user.Id, request.NewPassword, isTemporary: false, cancellationToken);
        return Results.NoContent();
    }

    private static async Task<IResult> PinAsync(
        PinSignInRequest request,
        HttpContext http,
        CurrentAccess access,
        PinService pins,
        SessionService sessions,
        CancellationToken cancellationToken)
    {
        if (!access.Business!.PinEnabled)
        {
            return Problems.Forbidden("pin_disabled", "Este negocio no usa PIN. Entra con tu usuario");
        }

        // La tele está a la vista de todos y no la opera nadie.
        var device = access.RequiredDevice;
        if (device.Role == DeviceRole.Tv)
        {
            return Problems.Forbidden("device_without_people", "En esta pantalla no se inicia sesión");
        }

        if (FindPinProblem(await pins.CheckAsync(device.Id, request.StaffMemberId, request.Pin, cancellationToken)) is { } problem)
        {
            return problem;
        }

        await sessions.StartAsync(
            http.Response, access.BusinessId, request.StaffMemberId, null, device.Id, remember: false, cancellationToken);
        return Results.NoContent();
    }

    /// <summary>
    /// Antes de lo delicado (corte, sacar dinero, devolver) la tableta pregunta si quien la tiene en la mano es quien
    /// entró. No cambia la sesión ni da más permisos.
    /// </summary>
    private static async Task<IResult> ConfirmAsync(
        ConfirmRequest request,
        CurrentAccess access,
        AppDbContext db,
        PinService pins,
        PasswordService passwords,
        CancellationToken cancellationToken)
    {
        var staffMemberId = access.RequiredPerson.StaffMemberId;
        if (request.Pin is { } pin)
        {
            return access.Device is { } device && access.Business!.PinEnabled
                ? FindPinProblem(await pins.CheckAsync(device.Id, staffMemberId, pin, cancellationToken)) ?? Results.NoContent()
                : Problems.Forbidden("pin_disabled", "Aquí no se usa PIN. Pon tu contraseña");
        }

        var username = await db.InTransactionAsync(
            token => (from staff in db.Set<StaffMember>()
                      where staff.Id == staffMemberId
                      join user in db.Set<AppUser>() on staff.UserId equals user.Id
                      select user.Username).SingleOrDefaultAsync(token),
            cancellationToken);
        return username is not null && request.Password is { } password
            && await passwords.SignInAsync(username, password, cancellationToken) is not null
                ? Results.NoContent()
                : Problems.Unauthorized("wrong_password", "Contraseña incorrecta. Tras 5 intentos hay que esperar 15 minutos.");
    }

    private static IResult? FindPinProblem(PinResult result) => result switch
    {
        PinResult.Correct => null,
        PinResult.Locked => Problems.TooManyAttempts("Demasiados intentos. Espera 15 minutos o entra con tu usuario"),
        _ => Problems.Unauthorized("wrong_pin", "PIN incorrecto"),
    };

    private static async Task<IResult> SetMyPinAsync(
        PinRequest request, CurrentAccess access, AppDbContext db, PinService pins, CancellationToken cancellationToken)
    {
        var person = access.RequiredPerson;
        if (person.Method != SignInMethod.Password)
        {
            return Problems.Forbidden("password_sign_in_required", "Entra con tu usuario y contraseña para hacer esto");
        }

        if (PinRules.FindProblem(request.Pin) is { } problem)
        {
            return Problems.Invalid(problem);
        }

        await pins.SetAsync(person.StaffMemberId, request.Pin, cancellationToken);

        // Si el dueño crea su PIN es porque quiere usarlo: no se le pide además encender un ajuste.
        if (person.Role == StaffRole.Owner)
        {
            await db.InTransactionAsync(
                token => db.Set<Business>().ExecuteUpdateAsync(set => set.SetProperty(business => business.PinEnabled, true), token),
                cancellationToken);
        }

        return Results.NoContent();
    }
}
