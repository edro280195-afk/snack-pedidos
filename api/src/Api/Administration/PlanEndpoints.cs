using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Access;
using SnackPedidos.Api.Commands;
using SnackPedidos.Api.Configuration;
using SnackPedidos.Api.Sync;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Administration;

/// <param name="LastDay">El último día cubierto. Vacío en práctica.</param>
/// <param name="PausesOn">Desde este día no se puede abrir caja.</param>
/// <param name="PaidUntil">Último día pagado, si ya hay un pago registrado.</param>
/// <param name="HasSamplePrices">El menú sigue con los precios de ejemplo.</param>
/// <param name="HasProducts">Hay algo que vender.</param>
/// <param name="HasOpenDay">Hay una caja abierta: antes de empezar toca hacer su corte.</param>
public sealed record PlanView(
    PlanStatus Status,
    bool IsPractice,
    DateOnly? LastDay,
    DateOnly? PausesOn,
    DateOnly? PaidUntil,
    decimal MonthlyPrice,
    int TrialDays,
    int GraceDays,
    bool HasSamplePrices,
    bool HasProducts,
    bool HasOpenDay);

/// <param name="Step">Hasta qué paso llegó.</param>
public sealed record OnboardingRequest(int Step);

public sealed record PriceEntry(Guid Id, decimal Price);

/// <summary>Los precios que el dueño ya revisó, todos juntos.</summary>
/// <param name="Options">Lo que cuesta de más cada opción.</param>
public sealed record ConfirmPricesRequest(List<PriceEntry> Products, List<PriceEntry> Options);

/// <summary>De practicar a vender de verdad.</summary>
public sealed class PlanService(AppDbContext db, CurrentAccess access, PlanTerms terms, TimeProvider clock)
{
    /// <summary>Los seis del arranque guiado y uno más que dice que ya terminó.</summary>
    private const int LastStep = 7;

    public Task<PlanView> ReadAsync(CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                var business = await db.Set<Business>().AsNoTracking().SingleAsync(token);
                var plan = PlanState.Of(business);
                return new PlanView(
                    plan.StatusAt(clock.GetUtcNow(), terms),
                    business.PracticeEndedAt is null,
                    plan.LastDay,
                    plan.PausesAt(terms) is { } pauses ? plan.DateOf(pauses) : null,
                    business.PaidUntil is { } paid ? plan.DateOf(paid.AddMinutes(-1)) : null,
                    terms.MonthlyPrice,
                    terms.TrialDays,
                    terms.GraceDays,
                    business.HasSamplePrices,
                    await HasProductsAsync(token),
                    await HasOpenDayAsync(token));
            },
            cancellationToken);

    /// <summary>
    /// Termina la práctica. No tiene regreso: lo que se vendió antes se queda, pero ya no cuenta. Si ya había pagado, vale
    /// su pago; si no, empiezan los días de prueba, que terminan completos en la hora de su ciudad.
    /// </summary>
    public Task<IResult> StartAsync(CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                // La misma fila que bloquea cada venta: nadie abre caja a medio cambio.
                var business = await BusinessRow.LockAsync(db, access.BusinessId, token);
                if (business.PracticeEndedAt is not null)
                {
                    return Problems.Conflict("already_started", "Ya habías empezado.");
                }

                if (business.PlanStatus == PlanStatus.Suspended)
                {
                    return Problems.Conflict("plan_suspended", "Tu plan está en pausa. Escríbenos para reactivarlo.");
                }

                if (await HasOpenDayAsync(token))
                {
                    return Problems.Conflict("day_open", "Primero haz el corte de la caja de práctica.");
                }

                if (!await HasProductsAsync(token))
                {
                    return Problems.Conflict("menu_empty", "Primero agrega algo a tu menú.");
                }

                if (business.HasSamplePrices)
                {
                    return Problems.Conflict("sample_prices", "Primero confirma tus precios.");
                }

                var now = clock.GetUtcNow();
                var plan = PlanState.Of(business);
                var isPaid = business.PaidUntil > now;
                DateTimeOffset? trialStart = isPaid ? null : now;
                DateTimeOffset? trialEnd = isPaid ? null : plan.EndOf(plan.DateOf(now).AddDays(terms.TrialDays));
                await db.Set<Business>().Where(entity => entity.Id == business.Id).ExecuteUpdateAsync(
                    set => set
                        .SetProperty(entity => entity.PlanStatus, isPaid ? PlanStatus.Active : PlanStatus.Trial)
                        .SetProperty(entity => entity.PracticeEndedAt, now)
                        .SetProperty(entity => entity.TrialStartedAt, trialStart)
                        .SetProperty(entity => entity.TrialEndsAt, trialEnd),
                    token);
                return Results.NoContent();
            },
            cancellationToken);

    /// <summary>Para seguir donde se quedó, aunque sea desde otro equipo.</summary>
    public Task<IResult> SaveStepAsync(int step, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                if (step is < 1 or > LastStep)
                {
                    return Problems.Invalid("Ese paso no existe.");
                }

                var businessId = access.BusinessId;
                await db.Set<Business>().Where(entity => entity.Id == businessId)
                    .ExecuteUpdateAsync(set => set.SetProperty(entity => entity.OnboardingStep, step), token);
                return Results.NoContent();
            },
            cancellationToken);

    /// <summary>Guarda todos los precios de una vez y anota que ya son los suyos.</summary>
    public Task<IResult> ConfirmPricesAsync(ConfirmPricesRequest request, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                db.ChangeTracker.Clear();
                var products = await db.Set<Product>().Where(product => product.Active).ToDictionaryAsync(product => product.Id, token);
                var options = await db.Set<OptionItem>().Where(option => option.Active).ToDictionaryAsync(option => option.Id, token);
                var groups = await db.Set<OptionGroup>().ToDictionaryAsync(group => group.Id, group => group.Kind, token);
                foreach (var entry in request.Products)
                {
                    if (!products.TryGetValue(entry.Id, out var product))
                    {
                        return Problems.NotFound("No encontramos ese producto");
                    }

                    if (CatalogRules.FindPriceProblem(entry.Price) is { } problem)
                    {
                        return Problems.Invalid($"{product.Name}: {problem}");
                    }

                    product.BasePrice = entry.Price;
                }

                foreach (var entry in request.Options)
                {
                    if (!options.TryGetValue(entry.Id, out var option))
                    {
                        return Problems.NotFound("No encontramos esa opción");
                    }

                    if (CatalogRules.FindPriceProblem(entry.Price) is { } problem)
                    {
                        return Problems.Invalid($"{option.Name}: {problem}");
                    }

                    if (entry.Price != 0 && groups[option.OptionGroupId] == OptionGroupKind.Remove)
                    {
                        return Problems.Invalid("Quitar algo no cambia el precio.");
                    }

                    option.PriceDelta = entry.Price;
                }

                await db.SaveChangesAsync(token);
                var businessId = access.BusinessId;
                await db.Set<Business>().Where(entity => entity.Id == businessId)
                    .ExecuteUpdateAsync(set => set.SetProperty(entity => entity.HasSamplePrices, false), token);
                return Results.NoContent();
            },
            cancellationToken);

    private Task<bool> HasProductsAsync(CancellationToken cancellationToken) =>
        db.Set<Product>().AnyAsync(product => product.Active, cancellationToken);

    private Task<bool> HasOpenDayAsync(CancellationToken cancellationToken) =>
        db.Set<SalesDay>().AnyAsync(day => day.ClosedAt == null, cancellationToken);
}

/// <summary>El plan y el arranque guiado. Solo el dueño, con su contraseña.</summary>
public static class PlanEndpoints
{
    public static void MapPlan(this IEndpointRouteBuilder routes)
    {
        var plan = routes.MapGroup("/api/admin/plan").RequirePermission(Permission.ManageBusiness);
        plan.MapGet("/", (PlanService service, CancellationToken cancellationToken) => service.ReadAsync(cancellationToken));
        plan.MapPost("/start", (PlanService service, CancellationToken cancellationToken) => service.StartAsync(cancellationToken))
            .AddEndpointFilter(new AnnounceChange());
        plan.MapPut("/onboarding", (OnboardingRequest request, PlanService service, CancellationToken cancellationToken) =>
            service.SaveStepAsync(request.Step, cancellationToken));
        plan.MapPut("/prices", (ConfirmPricesRequest request, PlanService service, CancellationToken cancellationToken) =>
            service.ConfirmPricesAsync(request, cancellationToken))
            .AddEndpointFilter(new AnnounceChange(catalog: true));
    }
}
