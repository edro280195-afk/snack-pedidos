using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Health;
using SnackPedidos.Infrastructure.Persistence;

var builder = WebApplication.CreateBuilder(args);
var settings = ApiSettings.Read(builder.Configuration);

// Render indica el puerto en la variable PORT.
if (builder.Configuration["PORT"] is { Length: > 0 } port)
{
    builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
}

builder.Services.AddPersistence(settings.AppConnection);
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<DatabaseStatus>();
builder.Services.AddHostedService<IsolationGuard>();
builder.Services.AddProblemDetails(options => options.CustomizeProblemDetails = SpanishProblems.Translate);
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins(settings.AllowedOrigins).AllowAnyHeader().AllowAnyMethod().AllowCredentials()));

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseCors();
app.MapHealth();

app.Run();

public partial class Program;
