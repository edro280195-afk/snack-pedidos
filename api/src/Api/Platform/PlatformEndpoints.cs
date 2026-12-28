using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Catalog;
using SnackPedidos.Infrastructure.Platform;

namespace SnackPedidos.Api.Platform;

public sealed record PlatformLoginRequest(string Username, string Password);

public sealed record PlatformPasswordRequest(string CurrentPassword, string NewPassword);

public sealed record PlatformMe(string Username, bool MustChangePassword);

/// <param name="MonthlyPrice">Lo que se propone al registrar un pago.</param>
public sealed record PlatformBusinesses(decimal MonthlyPrice, IReadOnlyList<BusinessSummary> Businesses);

/// <param name="UseTemplate">Con el menú de ejemplo, o en blanco.</param>
public sealed record CreateBusinessRequest(
    string Name, string Slug, string Timezone, string OwnerName, string OwnerUsername, bool UseTemplate = false);

/// <param name="TemporaryPassword">Se ve una sola vez. Vacía si esa persona ya tenía usuario.</param>
public sealed record BusinessCreated(Guid Id, string OwnerUsername, string? TemporaryPassword);

/// <param name="Until">Último día que cubre, completo.</param>
public sealed record PaymentRequest(DateOnly Until, decimal? Amount = null);

public sealed record SuspendRequest(string Reason);

public sealed record OwnerResetRequest(string Username);

/// <param name="Token">Va después de # en el enlace de un solo uso. Vence en una hora.</param>
public sealed record OwnerResetCreated(string Token);

/// <summary>
/// El panel de quien administra Antojo Listo. Aquí sí se nombra un negocio en la dirección, porque quien llama no
/// pertenece a ninguno. No hay ruta para ver pedidos, ventas ni clientes.
/// </summary>
public static class PlatformEndpoints
{
    public const string BasePath = "/api/platform";

    // El mismo texto para todo, también para un dueño de tienda que se equivocó de pantalla.
    private const string WrongPassword = "Usuario o contraseña incorrectos. Tras 5 intentos hay que esperar 15 minutos.";

    public static void MapPlatform(this IEndpointRouteBuilder routes)
    {
        var platform = routes.MapGroup(BasePath);
        platform.MapPost("/login", LoginAsync).AllowAnonymous().RequireRateLimiting(RateLimits.SignIn);
        platform.MapPost("/logout", async (HttpContext http, PlatformSessions sessions, CancellationToken cancellationToken) =>
        {
            await sessions.EndAsync(http, cancellationToken);
            return Results.NoContent();
        }).AllowAnonymous();
        platform.MapGet("/me", (PlatformAccess access) => new PlatformMe(access.Required.Username, access.Required.MustChangePassword))
            .RequirePlatform(allowsTemporaryPassword: true);
        platform.MapPost("/password", ChangePasswordAsync)
            .RequirePlatform(allowsTemporaryPassword: true).RequireRateLimiting(RateLimits.SignIn);

        var businesses = platform.MapGroup("/businesses").RequirePlatform().AddEndpointFilter(ExplainAsync);
        businesses.MapGet("/", async (PlatformAccess access, BusinessService service, PlanTerms terms, CancellationToken cancellationToken) =>
            new PlatformBusinesses(terms.MonthlyPrice, await service.ListAsync(access.Required.SessionHash, cancellationToken)));
        businesses.MapPost("/", CreateAsync);
        businesses.MapGet("/{id:guid}", async (Guid id, BusinessService service, CancellationToken cancellationToken) =>
            await service.ReadAsync(id, cancellationToken) is { } found ? Results.Ok(found) : Problems.NotFound("No encontramos ese negocio"));
        businesses.MapPost("/{id:guid}/payments", (
            Guid id, PaymentRequest request, PlatformAccess access, BusinessService service, DeviceNotifier notifier, CancellationToken cancellationToken) =>
            AnnounceAsync(
                service.RegisterPaymentAsync(id, request.Until, request.Amount, access.Required.Username, cancellationToken), notifier));
        businesses.MapPost("/{id:guid}/suspend", (
            Guid id, SuspendRequest request, PlatformAccess access, BusinessService service, DeviceNotifier notifier, CancellationToken cancellationToken) =>
            AnnounceAsync(service.SuspendAsync(id, request.Reason, access.Required.Username, cancellationToken), notifier));
        businesses.MapPost("/{id:guid}/resume", (
            Guid id, PlatformAccess access, BusinessService service, DeviceNotifier notifier, CancellationToken cancellationToken) =>
            AnnounceAsync(service.ResumeAsync(id, access.Required.Username, cancellationToken), notifier));
        businesses.MapPost("/{id:guid}/owner-reset", async (
            Guid id, OwnerResetRequest request, PlatformAccess access, BusinessService service, CancellationToken cancellationToken) =>
            new OwnerResetCreated(await service.CreateOwnerResetAsync(id, request.Username, access.Required.Username, cancellationToken)));
    }

    private static async Task<IResult> LoginAsync(
        PlatformLoginRequest request, HttpContext http, PasswordService passwords, PlatformSessions sessions, CancellationToken cancellationToken)
    {
        if (await passwords.SignInAsync(request.Username, request.Password, cancellationToken) is not { IsPlatformAdmin: true } user)
        {
            return Problems.Unauthorized("wrong_password", WrongPassword);
        }

        await sessions.StartAsync(http.Response, user.Id, cancellationToken);
        return Results.Ok(new PlatformMe(user.Username, user.MustChangePassword));
    }

    private static async Task<IResult> ChangePasswordAsync(
        PlatformPasswordRequest request,
        HttpContext http,
        PlatformAccess access,
        PasswordService passwords,
        PlatformSessions sessions,
        CancellationToken cancellationToken)
    {
        var admin = access.Required;
        if (await passwords.SignInAsync(admin.Username, request.CurrentPassword, cancellationToken) is null)
        {
            return Problems.Invalid("Tu contraseña actual no es correcta. Tras 5 intentos hay que esperar 15 minutos.", "wrong_password");
        }

        if (request.NewPassword == request.CurrentPassword)
        {
            return Problems.Invalid("Usa una contraseña distinta a la actual.");
        }

        if (PasswordRules.FindProblem(request.NewPassword, admin.Username) is { } problem)
        {
            return Problems.Invalid(problem);
        }

        await passwords.ChangeAsync(admin.UserId, request.NewPassword, isTemporary: false, cancellationToken);
        await sessions.StartAsync(http.Response, admin.UserId, cancellationToken);
        return Results.NoContent();
    }

    private static async Task<IResult> CreateAsync(
        CreateBusinessRequest request, PlatformAccess access, BusinessService service, CancellationToken cancellationToken)
    {
        var created = await service.CreateAsync(
            new NewBusiness(
                request.Name,
                request.Slug,
                request.Timezone,
                request.OwnerUsername,
                request.OwnerName,
                request.UseTemplate ? MenuTemplate.Snack : null),
            cancellationToken,
            access.Required.Username);
        return Results.Ok(new BusinessCreated(created.BusinessId, UsernameRules.Normalize(request.OwnerUsername), created.TemporaryPassword));
    }

    /// <summary>Las pantallas del negocio se enteran en ese momento de que ya pueden, o ya no pueden, abrir un día.</summary>
    private static async Task<IResult> AnnounceAsync(Task<PlanChange> work, DeviceNotifier notifier)
    {
        var change = await work;
        await notifier.ChangedAsync(change.BusinessId, change.Revision, []);
        return Results.NoContent();
    }

    /// <summary>Lo que no se pudo ya viene explicado en español.</summary>
    private static async ValueTask<object?> ExplainAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        try
        {
            return await next(context);
        }
        catch (PlatformException exception)
        {
            return Problems.Invalid(exception.Message);
        }
    }
}
