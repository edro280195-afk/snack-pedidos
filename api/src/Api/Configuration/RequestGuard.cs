namespace SnackPedidos.Api.Configuration;

/// <summary>
/// Las cookies viajan solas, así que otra página podría intentar una petición a nombre de la persona. Todo cambio, y
/// toda conexión en vivo, que venga de un navegador debe salir de una de nuestras apps.
/// </summary>
public static class RequestGuard
{
    public static void UseRequestGuard(this IApplicationBuilder app, string[] allowedOrigins) =>
        app.Use(async (context, next) =>
        {
            var headers = context.Response.Headers;
            headers.CacheControl = "no-store";
            headers.XContentTypeOptions = "nosniff";

            var method = context.Request.Method;
            var changesSomething = !(HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method));

            // CORS no protege los WebSocket: se abren con un GET y el navegador no pregunta antes.
            var needsKnownOrigin = changesSomething || context.Request.Path.StartsWithSegments("/hubs");
            var origin = context.Request.Headers.Origin.ToString();
            if (needsKnownOrigin && origin.Length > 0 && !allowedOrigins.Contains(origin, StringComparer.OrdinalIgnoreCase))
            {
                await Problems.Forbidden("origin_not_allowed", "No tienes permiso").ExecuteAsync(context);
                return;
            }

            await next(context);
        });
}
