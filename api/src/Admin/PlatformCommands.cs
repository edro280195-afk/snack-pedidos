using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Catalog;
using SnackPedidos.Infrastructure.Persistence;
using SnackPedidos.Infrastructure.Platform;

namespace SnackPedidos.Admin;

/// <summary>Altas y emergencias. Lo de todos los días se hace en el panel de plataforma.</summary>
internal static class PlatformCommands
{
    private const string DefaultOwnerName = "Dueño";

    public static async Task CreateAdminAsync(IConfiguration configuration, CommandOptions options, CancellationToken cancellationToken)
    {
        await using var services = Build(configuration);
        var username = options.Required("--username");
        var password = await services.GetRequiredService<BusinessService>().CreatePlatformAdminAsync(username, cancellationToken);
        ShowPassword(username, password);
    }

    public static async Task CreateBusinessAsync(IConfiguration configuration, CommandOptions options, CancellationToken cancellationToken)
    {
        await using var services = Build(configuration);
        var request = new NewBusiness(
            options.Required("--name"),
            options.Required("--slug"),
            options.Required("--timezone"),
            options.Required("--owner"),
            options.Optional("--owner-name") ?? DefaultOwnerName,
            ReadTemplate(options.Optional("--template")));
        var created = await services.GetRequiredService<BusinessService>().CreateAsync(request, cancellationToken);
        Console.WriteLine($"Negocio creado: {request.Name} ({request.Slug}), en modo práctica.");
        if (created.TemporaryPassword is { } password)
        {
            ShowPassword(request.OwnerUsername, password);
        }
        else
        {
            Console.WriteLine($"{request.OwnerUsername} ya tenía usuario: entra con su contraseña de siempre.");
        }
    }

    private static MenuTemplate? ReadTemplate(string? name) => name switch
    {
        null => null,
        MenuTemplate.SnackName => MenuTemplate.Snack,
        _ => throw new InvalidOperationException($"no hay una plantilla \"{name}\". Usa: {MenuTemplate.SnackName}"),
    };

    public static async Task ShowStatusAsync(IConfiguration configuration, CommandOptions options, CancellationToken cancellationToken)
    {
        await using var services = Build(configuration);
        var businesses = services.GetRequiredService<BusinessService>();
        var status = await businesses.ReadAsync(await businesses.FindAsync(options.Required("--slug"), cancellationToken), cancellationToken)
            ?? throw new PlatformException("Ese negocio no existe.");
        Console.WriteLine($"{status.Summary.Name} ({status.Summary.Slug})");
        Console.WriteLine($"Plan:       {PlanName(status.Summary.Plan)}");
        Console.WriteLine($"Cubierto:   {Day(status.Summary.LastDay)}");
        Console.WriteLine($"Pagado al:  {Day(status.PaidUntil)}");
        Console.WriteLine($"Se pausa:   {Day(status.Summary.PausesOn)}");
        Console.WriteLine($"Dueños:     {string.Join(", ", status.Owners.Select(owner => owner.Username))}");
        Console.WriteLine($"Personas:   {status.People}");
        Console.WriteLine($"Pantallas:  {status.Devices}");
    }

    public static async Task PayPlanAsync(IConfiguration configuration, CommandOptions options, CancellationToken cancellationToken)
    {
        if (!DateOnly.TryParseExact(options.Required("--until"), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var until))
        {
            throw new InvalidOperationException("--until lleva una fecha como 2027-02-28.");
        }

        await using var services = Build(configuration);
        var businesses = services.GetRequiredService<BusinessService>();
        await businesses.RegisterPaymentAsync(
            await businesses.FindAsync(options.Required("--slug"), cancellationToken), until, null, BusinessService.Console, cancellationToken);
        Console.WriteLine($"Pago registrado. El plan queda activo hasta el {until:yyyy-MM-dd}, incluido ese día.");
    }

    public static async Task ResetOwnerAsync(IConfiguration configuration, CommandOptions options, CancellationToken cancellationToken)
    {
        var app = options.Required("--app").TrimEnd('/');
        if (!Uri.TryCreate(app, UriKind.Absolute, out var address) || (address.Scheme != Uri.UriSchemeHttps && !address.IsLoopback))
        {
            throw new InvalidOperationException("--app lleva la dirección de la app del negocio, con https.");
        }

        await using var services = Build(configuration);
        var businesses = services.GetRequiredService<BusinessService>();
        var token = await businesses.CreateOwnerResetAsync(
            await businesses.FindAsync(options.Required("--slug"), cancellationToken),
            options.Required("--owner"),
            BusinessService.Console,
            cancellationToken);
        Console.WriteLine("Enlace de un solo uso. Vence en 1 hora:");

        // Después de # el navegador no lo manda a ningún servidor, así que no queda en registros.
        Console.WriteLine($"{app}/restablecer#{token}");
    }

    private static ServiceProvider Build(IConfiguration configuration)
    {
        var problems = new List<string>();
        var connection = configuration.GetConnectionString("Migrations");
        if (string.IsNullOrWhiteSpace(connection))
        {
            problems.Add("Falta ConnectionStrings__Migrations.");
        }

        var keys = AccessKeys.Read(name => configuration[name], problems);
        if (problems.Count > 0)
        {
            throw new InvalidOperationException($"{string.Join(' ', problems)} Ejecuta: database configure");
        }

        var terms = PlanSettings.Read(configuration, problems);
        if (problems.Count > 0)
        {
            throw new InvalidOperationException(string.Join(' ', problems));
        }

        return new ServiceCollection()
            .AddSingleton(TimeProvider.System)
            .AddPersistence(connection!)
            .AddAccess(keys!)
            .AddSingleton(terms)
            .AddSingleton<BusinessService>()
            .BuildServiceProvider();
    }

    private static string PlanName(PlanStatus plan) => plan switch
    {
        PlanStatus.Practice => "en práctica",
        PlanStatus.Trial => "en prueba",
        PlanStatus.Active => "activo",
        PlanStatus.PastDue => "vencido, en días de gracia",
        _ => "en pausa",
    };

    private static string Day(DateOnly? day) => day?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "—";

    private static void ShowPassword(string username, string password)
    {
        Console.WriteLine($"Usuario:             {username}");
        Console.WriteLine($"Contraseña temporal: {password}");
        Console.WriteLine("Cópiala ahora: no se vuelve a mostrar. Al entrar se pide cambiarla.");
    }
}
