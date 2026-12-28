using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Schedules;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Catalog;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Infrastructure.Platform;

/// <param name="Menu">Menú con el que empieza. Nulo para empezar en blanco.</param>
public sealed record NewBusiness(
    string Name, string Slug, string Timezone, string OwnerUsername, string OwnerName, MenuTemplate? Menu = null);

/// <summary>La contraseña temporal es nula cuando el dueño ya tenía usuario en la plataforma.</summary>
public sealed record CreatedBusiness(Guid BusinessId, string? TemporaryPassword);

/// <param name="LastDay">El último día que cubre su prueba o su pago.</param>
/// <param name="PausesOn">Desde este día ya no puede abrir caja.</param>
/// <param name="LastSeenAt">La última vez que alguien usó una pantalla o entró. No dice qué hizo.</param>
public sealed record BusinessSummary(
    Guid Id,
    string Name,
    string Slug,
    string Timezone,
    PlanStatus Plan,
    DateOnly? LastDay,
    DateOnly? PausesOn,
    DateTimeOffset CreatedAt,
    DateTimeOffset? LastSeenAt);

public sealed record BusinessOwner(string Name, string Username);

public sealed record PlatformEntry(
    Guid Id, PlatformActionKind Kind, string Actor, string? Detail, decimal? Amount, DateOnly? CoveredUntil, DateTimeOffset CreatedAt);

/// <param name="IsPractice">Todavía no toca "Empezar". Puede haber pagado antes.</param>
/// <param name="PaidUntil">Último día pagado, si ya pagó.</param>
public sealed record BusinessDetail(
    BusinessSummary Summary,
    bool IsPractice,
    DateOnly? PaidUntil,
    IReadOnlyList<BusinessOwner> Owners,
    int People,
    int Devices,
    IReadOnlyList<PlatformEntry> History);

/// <summary>Un cambio al plan, con la revisión nueva para avisar a las pantallas del negocio.</summary>
public sealed record PlanChange(Guid BusinessId, long Revision);

public sealed class PlatformException(string message) : Exception(message);

/// <summary>
/// Lo que nosotros hacemos con un negocio: darlo de alta, registrar su pago, pausarlo y ayudar a su dueño a entrar. Todo
/// queda anotado con quién lo hizo. Nada de aquí lee pedidos ni clientes.
/// </summary>
public sealed class BusinessService(
    BusinessDatabase database, SecretHasher hasher, SecretBox secrets, PasswordService passwords, PlanTerms terms, TimeProvider clock)
{
    /// <summary>Quien usa los comandos de administración, en la computadora que tiene la conexión.</summary>
    public const string Console = "consola";

    private const int HistorySize = 50;
    private const int MaxReason = 120;
    private const decimal MaxAmount = 100_000;

    public async Task<CreatedBusiness> CreateAsync(NewBusiness request, CancellationToken cancellationToken, string actor = Console)
    {
        var username = UsernameRules.Normalize(request.OwnerUsername);
        Check(SlugRules.FindProblem(request.Slug));
        Check(UsernameRules.FindProblem(username));
        Check(NameRules.FindProblem(request.Name, 60));
        Check(NameRules.FindProblem(request.OwnerName, 40));
        Check(TimeZoneInfo.TryFindSystemTimeZoneById(request.Timezone, out var zone) && zone.HasIanaId
            ? null
            : "La zona horaria no existe. Ejemplo: America/Matamoros");

        var businessId = Guid.CreateVersion7();
        var vapid = VapidKeys.Create();
        var now = clock.GetUtcNow();
        if (await FindIdAsync(request.Slug, cancellationToken) is not null)
        {
            throw SlugTaken(request.Slug);
        }

        await using var db = database.Open(businessId);
        try
        {
            return await db.InTransactionAsync(
                async token =>
                {
                    var owner = await db.Set<AppUser>().SingleOrDefaultAsync(user => user.Username == username, token);
                    string? temporary = null;
                    if (owner is null)
                    {
                        temporary = TemporaryPassword.Create();
                        owner = NewUser(username, temporary, now);
                        db.Add(owner);
                    }

                    db.Add(new Business
                    {
                        Id = businessId,
                        Name = request.Name.Trim(),
                        Slug = request.Slug,
                        Timezone = request.Timezone,
                        VapidPublicKey = vapid.PublicKey,
                        VapidPrivateKeyEncrypted = secrets.Seal(businessId, vapid.PrivateKey),
                        HasSamplePrices = request.Menu is not null,
                        CreatedAt = now,
                    });
                    db.Add(new StaffMember
                    {
                        UserId = owner.Id,
                        Name = request.OwnerName.Trim(),
                        Color = StaffColors.ForPosition(0),
                        Role = StaffRole.Owner,
                        CreatedAt = now,
                    });
                    request.Menu?.AddTo(db);
                    db.Add(new PlatformAction { Kind = PlatformActionKind.Created, Actor = actor, CreatedAt = now });
                    await db.SaveChangesAsync(token);
                    return new CreatedBusiness(businessId, temporary);
                },
                cancellationToken);
        }
        catch (DbUpdateException exception) when (exception.InnerException is Npgsql.PostgresException { ConstraintName: "ix_business_slug" })
        {
            throw SlugTaken(request.Slug);
        }
        catch (DbUpdateException exception) when (exception.InnerException is Npgsql.PostgresException { ConstraintName: "ix_app_user_username" })
        {
            throw new PlatformException($"Alguien acaba de crear el usuario {username}. Intenta de nuevo.");
        }
    }

    public async Task<string> CreatePlatformAdminAsync(string requestedUsername, CancellationToken cancellationToken)
    {
        var username = UsernameRules.Normalize(requestedUsername);
        Check(UsernameRules.FindProblem(username));
        var temporary = TemporaryPassword.Create();
        await using var db = database.Open(null);
        return await db.InTransactionAsync(
            async token =>
            {
                if (await db.Set<AppUser>().AnyAsync(user => user.Username == username, token))
                {
                    throw new PlatformException($"El usuario {username} ya existe.");
                }

                var admin = NewUser(username, temporary, clock.GetUtcNow());
                admin.IsPlatformAdmin = true;
                db.Add(admin);
                await db.SaveChangesAsync(token);
                return temporary;
            },
            cancellationToken);
    }

    /// <summary>Todos los negocios. La base solo contesta si esa sesión de plataforma sigue vigente.</summary>
    public async Task<IReadOnlyList<BusinessSummary>> ListAsync(string sessionHash, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        await using var db = database.Open(null);
        var rows = await db.InTransactionAsync(
            token => db.Database.SqlQuery<ListedBusiness>($"SELECT * FROM platform_businesses({sessionHash}, {now})").ToListAsync(token),
            cancellationToken);
        return
        [
            .. rows.Select(row => Summarize(
                row.Id,
                row.Name,
                row.Slug,
                new PlanState(ReadStatus(row.PlanStatus), row.TrialEndsAt, row.PaidUntil, row.Timezone),
                row.CreatedAt,
                row.LastSeenAt)),
        ];
    }

    /// <exception cref="PlatformException">No hay un negocio con ese enlace.</exception>
    public async Task<Guid> FindAsync(string slug, CancellationToken cancellationToken) =>
        await FindIdAsync(slug, cancellationToken) ?? throw new PlatformException($"No hay un negocio con el enlace {slug}.");

    /// <returns>Nulo si no existe.</returns>
    public async Task<BusinessDetail?> ReadAsync(Guid businessId, CancellationToken cancellationToken)
    {
        await using var db = database.Open(businessId);
        return await db.InTransactionAsync(
            async token =>
            {
                var business = await db.Set<Business>().AsNoTracking().SingleOrDefaultAsync(token);
                if (business is null)
                {
                    return null;
                }

                var plan = PlanState.Of(business);
                var seen = await db.Set<Device>().MaxAsync(device => device.LastSeenAt, token);
                var entered = await db.Set<UserSession>().MaxAsync(session => (DateTimeOffset?)session.CreatedAt, token);
                return new BusinessDetail(
                    Summarize(business.Id, business.Name, business.Slug, plan, business.CreatedAt, seen is null || entered > seen ? entered : seen),
                    business.PracticeEndedAt is null,
                    business.PaidUntil is { } paid ? plan.DateOf(paid.AddMinutes(-1)) : null,
                    await Owners(db).Select(row => new BusinessOwner(row.Staff.Name, row.User.Username)).ToListAsync(token),
                    await db.Set<StaffMember>().CountAsync(staff => staff.Active, token),
                    await db.Set<Device>().CountAsync(device => device.RevokedAt == null, token),
                    await db.Set<PlatformAction>()
                        .OrderByDescending(action => action.CreatedAt)
                        .Take(HistorySize)
                        .Select(action => new PlatformEntry(
                            action.Id, action.Kind, action.Actor, action.Detail, action.Amount, action.CoveredUntil, action.CreatedAt))
                        .ToListAsync(token));
            },
            cancellationToken);
    }

    /// <summary>
    /// El plan cubre el día completo indicado, en la hora del negocio. Si estaba en pausa vuelve a trabajar; si todavía
    /// practica, sigue practicando hasta que su dueño decida empezar.
    /// </summary>
    public Task<PlanChange> RegisterPaymentAsync(
        Guid businessId, DateOnly until, decimal? amount, string actor, CancellationToken cancellationToken)
    {
        Check(amount is < 0 or > MaxAmount ? "Revisa la cantidad del pago." : null);
        Check(StoreClock.IsUsable(until) ? null : "Revisa la fecha del pago.");
        return ChangePlanAsync(
            businessId,
            (business, now) =>
            {
                var paidUntil = PlanState.Of(business).EndOf(until);
                Check(paidUntil > now ? null : "La fecha de pago ya pasó.");
                business.PaidUntil = paidUntil;
                business.PlanStatus = business.PracticeEndedAt is null ? PlanStatus.Practice : PlanStatus.Active;
                return new PlatformAction { Kind = PlatformActionKind.Paid, Actor = actor, Amount = amount, CoveredUntil = until };
            },
            cancellationToken);
    }

    /// <summary>Ya no podrá abrir un día nuevo. El que tenga abierto lo termina con normalidad.</summary>
    public Task<PlanChange> SuspendAsync(Guid businessId, string reason, string actor, CancellationToken cancellationToken)
    {
        var detail = reason.Trim();
        Check(detail.Length is > 0 and <= MaxReason && !detail.Any(char.IsControl) ? null : $"Escribe el motivo, de hasta {MaxReason} letras.");
        return ChangePlanAsync(
            businessId,
            (business, _) =>
            {
                Check(business.PlanStatus == PlanStatus.Suspended ? "Ese negocio ya está en pausa." : null);
                business.PlanStatus = PlanStatus.Suspended;
                return new PlatformAction { Kind = PlatformActionKind.Suspended, Actor = actor, Detail = detail };
            },
            cancellationToken);
    }

    /// <summary>Quita la pausa que pusimos nosotros. Si además se le venció el plan, lo que hace falta es un pago.</summary>
    public Task<PlanChange> ResumeAsync(Guid businessId, string actor, CancellationToken cancellationToken) =>
        ChangePlanAsync(
            businessId,
            (business, now) =>
            {
                Check(business.PlanStatus == PlanStatus.Suspended ? null : "Ese negocio no está en pausa.");
                business.PlanStatus = business.PracticeEndedAt is null
                    ? PlanStatus.Practice
                    : business.PaidUntil is null ? PlanStatus.Trial : PlanStatus.Active;
                Check(PlanState.Of(business).StatusAt(now, terms) == PlanStatus.Suspended
                    ? "Su plan ya venció. Registra un pago para reactivarlo."
                    : null);
                return new PlatformAction { Kind = PlatformActionKind.Resumed, Actor = actor };
            },
            cancellationToken);

    /// <returns>El secreto de un enlace de un solo uso.</returns>
    public async Task<string> CreateOwnerResetAsync(
        Guid businessId, string ownerUsername, string actor, CancellationToken cancellationToken)
    {
        var username = UsernameRules.Normalize(ownerUsername);
        await using var db = database.Open(businessId);
        var owner = await db.InTransactionAsync(
            async token =>
            {
                var found = await Owners(db).Where(row => row.User.Username == username).Select(row => (Guid?)row.User.Id).SingleOrDefaultAsync(token);
                if (found is not null)
                {
                    db.Add(new PlatformAction
                    {
                        Kind = PlatformActionKind.OwnerReset,
                        Actor = actor,
                        Detail = username,
                        CreatedAt = clock.GetUtcNow(),
                    });
                    await db.SaveChangesAsync(token);
                }

                return found;
            },
            cancellationToken);
        return await passwords.CreateResetAsync(
            owner ?? throw new PlatformException($"{username} no es dueño de ese negocio."), cancellationToken);
    }

    private async Task<PlanChange> ChangePlanAsync(
        Guid businessId, Func<Business, DateTimeOffset, PlatformAction> change, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        await using var db = database.Open(businessId);
        return await db.InTransactionAsync(
            async token =>
            {
                // La misma fila que bloquea cada venta: el cambio no se mezcla con una apertura de caja.
                var business = await db.Set<Business>()
                    .FromSql($"SELECT * FROM business WHERE id = {businessId} FOR UPDATE")
                    .SingleOrDefaultAsync(token) ?? throw new PlatformException("Ese negocio no existe.");
                var action = change(business, now);
                action.CreatedAt = now;
                business.Revision++;
                db.Add(action);
                await db.SaveChangesAsync(token);
                return new PlanChange(businessId, business.Revision);
            },
            cancellationToken);
    }

    private BusinessSummary Summarize(
        Guid id, string name, string slug, PlanState plan, DateTimeOffset createdAt, DateTimeOffset? lastSeenAt) => new(
        id,
        name,
        slug,
        plan.Timezone,
        plan.StatusAt(clock.GetUtcNow(), terms),
        plan.LastDay,
        plan.PausesAt(terms) is { } pauses ? plan.DateOf(pauses) : null,
        createdAt,
        lastSeenAt);

    private static IQueryable<OwnerRow> Owners(AppDbContext db) =>
        from staff in db.Set<StaffMember>()
        join user in db.Set<AppUser>() on staff.UserId equals user.Id
        where staff.Role == StaffRole.Owner && staff.Active
        orderby staff.CreatedAt
        select new OwnerRow { Staff = staff, User = user };

    private async Task<Guid?> FindIdAsync(string slug, CancellationToken cancellationToken)
    {
        await using var db = database.Open(null);
        return await db.InTransactionAsync(
            token => db.Database.SqlQuery<Guid?>($"SELECT find_business({slug}) AS \"Value\"").SingleAsync(token), cancellationToken);
    }

    private static PlanStatus ReadStatus(string text) => Enum.Parse<PlanStatus>(text.Replace("_", string.Empty, StringComparison.Ordinal), ignoreCase: true);

    private AppUser NewUser(string username, string temporaryPassword, DateTimeOffset now) => new()
    {
        Username = username,
        PasswordHash = hasher.HashPassword(temporaryPassword),
        MustChangePassword = true,
        PasswordChangedAt = now,
        CreatedAt = now,
    };

    private sealed class OwnerRow
    {
        public required StaffMember Staff { get; init; }
        public required AppUser User { get; init; }
    }

    /// <summary>Un renglón de platform_businesses.</summary>
    private sealed record ListedBusiness(
        Guid Id,
        string Name,
        string Slug,
        string Timezone,
        string PlanStatus,
        DateTimeOffset? TrialEndsAt,
        DateTimeOffset? PaidUntil,
        DateTimeOffset CreatedAt,
        DateTimeOffset? LastSeenAt);

    private static PlatformException SlugTaken(string slug) => new($"El enlace {slug} ya está ocupado.");

    private static void Check(string? problem)
    {
        if (problem is not null)
        {
            throw new PlatformException(problem);
        }
    }
}
