using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Platform;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;

namespace SnackPedidos.Api.Access;

/// <summary>Lo que exige una ruta. Las que no declaran nada exigen una persona con sesión completa.</summary>
public sealed record AccessRequirement(
    bool NeedsPerson, bool NeedsDevice = false, bool AllowsTemporaryPassword = false, Permission? Permission = null)
    : IAuthorizationRequirement
{
    public static readonly AccessRequirement Default = new(NeedsPerson: true);
}

public static class AccessRuleExtensions
{
    public static TBuilder RequirePerson<TBuilder>(this TBuilder builder, bool allowsTemporaryPassword = false)
        where TBuilder : IEndpointConventionBuilder =>
        builder.Require(new AccessRequirement(NeedsPerson: true, AllowsTemporaryPassword: allowsTemporaryPassword));

    public static TBuilder RequireDevice<TBuilder>(this TBuilder builder)
        where TBuilder : IEndpointConventionBuilder =>
        builder.Require(new AccessRequirement(NeedsPerson: false, NeedsDevice: true));

    public static TBuilder RequirePermission<TBuilder>(this TBuilder builder, Permission permission)
        where TBuilder : IEndpointConventionBuilder =>
        builder.Require(new AccessRequirement(NeedsPerson: true, Permission: permission));

    private static TBuilder Require<TBuilder>(this TBuilder builder, AccessRequirement requirement)
        where TBuilder : IEndpointConventionBuilder =>
        builder.RequireAuthorization(policy => policy.AddRequirements(requirement));
}

public sealed class AccessRequirementHandler(CurrentAccess access) : AuthorizationHandler<AccessRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, AccessRequirement requirement)
    {
        if (FindProblem(access, requirement) is null)
        {
            context.Succeed(requirement);
        }

        return Task.CompletedTask;
    }

    public static AccessProblem? FindProblem(CurrentAccess access, AccessRequirement requirement)
    {
        if (requirement.NeedsDevice && access.Device is null)
        {
            return AccessProblem.DeviceNotLinked;
        }

        if (!requirement.NeedsPerson)
        {
            return null;
        }

        if (access.Person is not { } person)
        {
            return AccessProblem.SignInRequired;
        }

        if (person.MustChangePassword && !requirement.AllowsTemporaryPassword)
        {
            return AccessProblem.PasswordChangeRequired;
        }

        if (requirement.Permission is not { } permission)
        {
            return null;
        }

        if (!access.Can(permission))
        {
            return AccessProblem.NotAllowed;
        }

        // Cuatro números bastan para vender, no para cambiar quién manda en el negocio.
        return permission == Permission.ManageBusiness && person.Method != SignInMethod.Password
            ? AccessProblem.PasswordSignInRequired
            : null;
    }
}

public enum AccessProblem
{
    SignInRequired,
    DeviceNotLinked,
    PasswordChangeRequired,
    PasswordSignInRequired,
    NotAllowed,
}

/// <summary>Explica en español por qué no se puede, con un código para que la app sepa a dónde llevar a la persona.</summary>
public sealed class AccessResultHandler : IAuthorizationMiddlewareResultHandler
{
    public async Task HandleAsync(
        RequestDelegate next, HttpContext context, AuthorizationPolicy policy, PolicyAuthorizationResult authorizeResult)
    {
        if (authorizeResult.Succeeded)
        {
            await next(context);
            return;
        }

        if (policy.Requirements.OfType<PlatformRequirement>().Any())
        {
            var admin = context.RequestServices.GetRequiredService<PlatformAccess>().Admin;
            await (admin is null
                ? Problems.Unauthorized("platform_sign_in_required", "Vuelve a entrar")
                : Problems.Forbidden("password_change_required", "Primero cambia tu contraseña")).ExecuteAsync(context);
            return;
        }

        var access = context.RequestServices.GetRequiredService<CurrentAccess>();
        var problem = policy.Requirements.OfType<AccessRequirement>()
            .Select(requirement => AccessRequirementHandler.FindProblem(access, requirement))
            .FirstOrDefault(found => found is not null);
        var result = problem switch
        {
            AccessProblem.SignInRequired => Problems.Unauthorized("sign_in_required", "Vuelve a entrar"),
            AccessProblem.DeviceNotLinked => Problems.Unauthorized("device_not_linked", "Este equipo no está vinculado"),
            AccessProblem.PasswordChangeRequired => Problems.Forbidden("password_change_required", "Primero cambia tu contraseña"),
            AccessProblem.PasswordSignInRequired =>
                Problems.Forbidden("password_sign_in_required", "Entra con tu usuario y contraseña para hacer esto"),
            _ => Problems.Forbidden("not_allowed", "No tienes permiso"),
        };
        await result.ExecuteAsync(context);
    }
}
