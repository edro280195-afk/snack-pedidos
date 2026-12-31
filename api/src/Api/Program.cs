using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Administration;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Customers;
using SnackPedidos.Api.Devices;
using SnackPedidos.Api.Health;
using SnackPedidos.Api.Places;
using SnackPedidos.Api.Platform;
using SnackPedidos.Api.Reports;
using SnackPedidos.Api.Schedules;
using SnackPedidos.Api.Stores;
using SnackPedidos.Api.Supplies;
using SnackPedidos.Api.Sync;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Photos;
using SnackPedidos.Infrastructure.Places;
using SnackPedidos.Infrastructure.Platform;
using SnackPedidos.Infrastructure.Push;

var builder = WebApplication.CreateBuilder(args);
var settings = ApiSettings.Read(builder.Configuration);

// Render indica el puerto en la variable PORT.
if (builder.Configuration["PORT"] is { Length: > 0 } port)
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
}

builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 1024 * 1024);

builder.Services.AddPersistence(settings.AppConnection);
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<DatabaseStatus>();
builder.Services.AddHostedService<IsolationGuard>();

builder.Services.AddAccess(settings.Keys);
builder.Services.AddSingleton(settings.Plan);
builder.Services.AddSingleton<BusinessService>();
builder.Services.AddScoped<CurrentAccess>();
builder.Services.AddScoped<PinService>();
builder.Services.AddScoped<IdentityCheck>();
builder.Services.AddScoped<DeviceService>();
builder.Services.AddScoped<StaffService>();
builder.Services.AddScoped<ClosingReader>();
builder.Services.AddScoped<TodayReader>();
builder.Services.AddScoped<ReportReader>();
builder.Services.AddScoped<PlanService>();
builder.Services.AddScoped<PlatformAccess>();
builder.Services.AddSingleton<PlatformSessions>();
builder.Services.AddScoped<AttendanceService>();
builder.Services.AddScoped<ShiftService>();
builder.Services.AddScoped<OpeningHoursService>();
builder.Services.AddSingleton(new PhotoStorage(settings.Photos));
builder.Services.AddSingleton<PhotoProcessor>();
builder.Services.AddScoped<CatalogService>();
builder.Services.AddScoped<PhotoService>();
builder.Services.AddScoped<StockEditor>();
builder.Services.AddScoped<SupplyService>();
builder.Services.AddScoped<BuyingService>();
builder.Services.AddScoped<SupplyReader>();
builder.Services.AddSingleton<PairingService>();
builder.Services.AddSingleton<SessionService>();
builder.Services.AddScoped<CommandProcessor>();
builder.Services.AddScoped<StateReader>();
builder.Services.AddScoped<OrderHistoryReader>();
builder.Services.AddSingleton<DeviceConnections>();
builder.Services.AddSingleton<DeviceNotifier>();
builder.Services.AddSignalR();

builder.Services.AddMemoryCache();
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton(new CustomerPages(settings.CustomerUrl));
builder.Services.AddSingleton(settings.Push);
builder.Services.AddSingleton(_ => new PushTransport());
builder.Services.AddSingleton<PushClient>();
builder.Services.AddSingleton(_ => new TabletPushTransport());
builder.Services.AddSingleton(services => new TabletPushClient(
    services.GetRequiredService<TabletPushTransport>(), settings.TabletPush, services.GetRequiredService<TimeProvider>()));
builder.Services.AddSingleton<CounterCalls>();
builder.Services.AddSingleton<OrderLinks>();
builder.Services.AddSingleton<OrderPageConnections>();
builder.Services.AddSingleton<OrderPageUpdates>();
builder.Services.AddHostedService(services => services.GetRequiredService<OrderPageUpdates>());
builder.Services.AddSingleton<NoticeSender>();
builder.Services.AddHostedService(services => services.GetRequiredService<NoticeSender>());
builder.Services.AddSingleton<PickupWatch>();
builder.Services.AddHostedService(services => services.GetRequiredService<PickupWatch>());
builder.Services.AddSingleton<CustomerCleanup>();
builder.Services.AddHostedService(services => services.GetRequiredService<CustomerCleanup>());
builder.Services.AddScoped<CustomerAccess>();
builder.Services.AddScoped<VisitorService>();
builder.Services.AddScoped<OrderPageReader>();
builder.Services.AddSingleton<StoreDirectory>();
builder.Services.AddSingleton(_ => new PlaceSearchTransport(settings.PlaceSearch));
builder.Services.AddSingleton<PlaceFinder>();
builder.Services.AddScoped<AddMoreService>();
builder.Services.AddScoped<PickupService>();

builder.Services.AddScoped<IAuthorizationHandler, AccessRequirementHandler>();
builder.Services.AddScoped<IAuthorizationHandler, PlatformRequirementHandler>();
builder.Services.AddSingleton<IAuthorizationMiddlewareResultHandler, AccessResultHandler>();
builder.Services.AddAuthentication(CredentialHandler.SchemeName)
    .AddScheme<AuthenticationSchemeOptions, CredentialHandler>(CredentialHandler.SchemeName, null)
    .AddScheme<AuthenticationSchemeOptions, PlatformHandler>(PlatformHandler.SchemeName, null);

// Una ruta nueva que olvide decir quién puede usarla queda cerrada.
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new AuthorizationPolicyBuilder().AddRequirements(AccessRequirement.Default).Build());

// En desarrollo un cuerpo mal formado lanzaría una excepción; así responde igual que en producción.
builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = false);

builder.Services.AddRateLimits(settings.ClientIpHeader);
builder.Services.AddProblemDetails(options => options.CustomizeProblemDetails = SpanishProblems.Translate);
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower, allowIntegerValues: false));
    options.SerializerOptions.Converters.Add(new ClockTimeConverter());
    options.SerializerOptions.RespectNullableAnnotations = true;
    options.SerializerOptions.RespectRequiredConstructorParameters = true;
});
string[] origins = [.. settings.AllowedOrigins, InstalledApp.Origin];
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
        policy.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod().AllowCredentials().WithExposedHeaders(AccessTokens.Headers));
    options.AddPolicy(CustomerEndpoints.CorsPolicy, policy =>
        policy.WithOrigins(settings.CustomerUrl).AllowAnyHeader().AllowAnyMethod().AllowCredentials());
});

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseRequestGuard(origins, settings.CustomerUrl);
app.UseRouting();
app.UseCors();
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();

app.MapHealth();
app.MapAuth();
app.MapDevices();
app.MapSync();
app.MapDeviceAdministration();
app.MapStaff();
app.MapSettings();
app.MapSchedules();
app.MapClosings();
app.MapReports();
app.MapPlan();
app.MapPlatform();
app.MapCatalog();
app.MapSupplies();
app.MapCustomers();
app.MapStores();
app.MapPlaces();

// Sin esto, una dirección que no existe pediría iniciar sesión.
app.MapFallback("{*path}", () => Results.NotFound()).AllowAnonymous();

app.Run();

public partial class Program;
