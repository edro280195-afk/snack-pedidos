using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;

namespace SnackPedidos.Api.Platform;

/// <param name="SessionHash">Huella de su sesión. La base la vuelve a revisar antes de enseñar la lista de negocios.</param>
public sealed record PlatformAdmin(Guid UserId, string Username, Guid SessionId, string SessionHash, bool MustChangePassword);

/// <summary>Quien administra la plataforma. No tiene negocio: por eso no puede usar ninguna ruta de una tienda.</summary>
public sealed class PlatformAccess
{
    public PlatformAdmin? Admin { get; private set; }

    public PlatformAdmin Required => Admin ?? throw new InvalidOperationException("Esta operación es de la plataforma.");

    public void Set(PlatformAdmin admin) => Admin = admin;
}

/// <summary>Solo revisa la sesión de plataforma. La de un negocio no cuenta aquí, ni esta allá.</summary>
public sealed class PlatformHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    PlatformSessions sessions,
    PlatformAccess access)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "Plataforma";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (await sessions.FindAsync(Request, Context.RequestAborted) is not { } admin)
        {
            return AuthenticateResult.NoResult();
        }

        access.Set(admin);
        var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, admin.UserId.ToString())], SchemeName);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
    }
}

public sealed record PlatformRequirement(bool AllowsTemporaryPassword) : IAuthorizationRequirement;

public sealed class PlatformRequirementHandler(PlatformAccess access) : AuthorizationHandler<PlatformRequirement>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, PlatformRequirement requirement)
    {
        if (access.Admin is { } admin && (!admin.MustChangePassword || requirement.AllowsTemporaryPassword))
        {
            context.Succeed(requirement);
        }

        return Task.CompletedTask;
    }
}

public static class PlatformRuleExtensions
{
    public static TBuilder RequirePlatform<TBuilder>(this TBuilder builder, bool allowsTemporaryPassword = false)
        where TBuilder : IEndpointConventionBuilder =>
        builder.RequireAuthorization(policy => policy
            .AddAuthenticationSchemes(PlatformHandler.SchemeName)
            .AddRequirements(new PlatformRequirement(allowsTemporaryPassword)));
}
