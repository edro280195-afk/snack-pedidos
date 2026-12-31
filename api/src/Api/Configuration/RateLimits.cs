using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;
using SnackPedidos.Api.Access;

namespace SnackPedidos.Api.Configuration;

/// <summary>
/// Frenos por origen. Son la segunda barrera: la primera es el bloqueo por usuario y por persona, que vive en la
/// base y no depende de conocer la dirección real del visitante.
/// </summary>
public static class RateLimits
{
    public const string SignIn = "sign-in";
    public const string Pin = "pin";
    public const string PairingStart = "pairing-start";
    public const string PairingClaim = "pairing-claim";
    public const string PairingApprove = "pairing-approve";
    public const string CustomerRead = "customer-read";
    public const string CustomerWrite = "customer-write";
    public const string Places = "places";
    public const string CustomerPlaces = "customer-places";

    public static void AddRateLimits(this IServiceCollection services, string? clientIpHeader) =>
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.AddPolicy(SignIn, context => PerMinute(ClientAddress(context, clientIpHeader), 20));
            options.AddPolicy(PairingStart, context => PerMinute(ClientAddress(context, clientIpHeader), 10));
            options.AddPolicy(PairingClaim, context => PerMinute(ClientAddress(context, clientIpHeader), 120));
            options.AddPolicy(Pin, context => PerMinute(Access(context).Device?.Id.ToString() ?? "sin-equipo", 30));

            // Toda la fila puede estar en el Wi-Fi de la tienda, que hacia afuera es una sola dirección.
            options.AddPolicy(CustomerRead, context => PerMinute(ClientAddress(context, clientIpHeader), 600));
            options.AddPolicy(CustomerWrite, context => PerMinute(ClientAddress(context, clientIpHeader), 60));

            // El buscador de direcciones es prestado: ningún negocio puede acabárselo.
            options.AddPolicy(Places, context => PerMinute(Access(context).Business?.Id.ToString() ?? "sin-negocio", 60));
            options.AddPolicy(CustomerPlaces, context => PerMinute(ClientAddress(context, clientIpHeader), 60));

            // Un código equivocado podría vincular la tele de otra tienda: cinco intentos por negocio cada diez minutos.
            options.AddPolicy(PairingApprove, context => RateLimitPartition.GetFixedWindowLimiter(
                Access(context).Business?.Id.ToString() ?? "sin-negocio",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 5, Window = TimeSpan.FromMinutes(10) }));
        });

    private static RateLimitPartition<string> PerMinute(string key, int limit) =>
        RateLimitPartition.GetFixedWindowLimiter(
            key, _ => new FixedWindowRateLimiterOptions { PermitLimit = limit, Window = TimeSpan.FromMinutes(1) });

    private static CurrentAccess Access(HttpContext context) => context.RequestServices.GetRequiredService<CurrentAccess>();

    private static string ClientAddress(HttpContext context, string? header) =>
        (header is null ? null : context.Request.Headers[header].ToString()) is { Length: > 0 and <= 64 } value
            ? value
            : context.Connection.RemoteIpAddress?.ToString() ?? "desconocida";
}
