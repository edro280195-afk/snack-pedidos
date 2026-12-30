using Microsoft.EntityFrameworkCore;
using Npgsql;
using SnackPedidos.Api.Access;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Infrastructure.Access;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Administration;

public enum StaffProblem
{
    None,
    NotFound,
    Invalid,
    UsernameTaken,
    NotAllowed,
}

public sealed record StaffResult(StaffProblem Problem = StaffProblem.None, string? Message = null, object? Value = null)
{
    public static readonly StaffResult Done = new();
    public static readonly StaffResult NotFound = new(StaffProblem.NotFound);
    public static readonly StaffResult UsernameTaken = new(StaffProblem.UsernameTaken);

    public static StaffResult Invalid(string message) => new(StaffProblem.Invalid, message);

    public static StaffResult NotAllowed(string message) => new(StaffProblem.NotAllowed, message);

    public static StaffResult With(object value) => new(Value: value);
}

/// <summary>Personas del negocio activo. Solo lo usa un dueño que entró con su contraseña.</summary>
public sealed class StaffService(
    AppDbContext db, CurrentAccess access, SecretHasher hasher, PasswordService passwords, PinService pins, Memberships memberships, TimeProvider clock)
{
    private const int MaxNameLength = 40;
    private const int MaxPeople = 100;
    private const int MaxChanges = 50;

    public Task<List<StaffListItem>> ListAsync(CancellationToken cancellationToken)
    {
        var me = access.RequiredPerson.StaffMemberId;
        return db.InTransactionAsync(
            token => (
                from staff in db.Set<StaffMember>()
                join user in db.Set<AppUser>() on staff.UserId equals user.Id into users
                from user in users.DefaultIfEmpty()
                orderby staff.Active descending, staff.CreatedAt
                select new StaffListItem(
                    staff.Id,
                    staff.Name,
                    staff.Color,
                    staff.Role,
                    staff.Active,
                    user == null ? null : user.Username,
                    staff.PinHash != null,
                    user != null && user.MustChangePassword,
                    staff.CanRunSalesDay,
                    staff.Id == me)).ToListAsync(token),
            cancellationToken);
    }

    public async Task<StaffResult> CreateAsync(CreateStaffRequest request, CancellationToken cancellationToken)
    {
        var username = string.IsNullOrWhiteSpace(request.Username) ? null : UsernameRules.Normalize(request.Username);
        var pin = string.IsNullOrEmpty(request.Pin) ? null : request.Pin;
        var problem = NameRules.FindProblem(request.Name, MaxNameLength)
            ?? (username is null ? null : UsernameRules.FindProblem(username))
            ?? (pin is null ? null : PinRules.FindProblem(pin))
            ?? (username is null && pin is null ? "Dale un PIN o un usuario para que pueda entrar." : null);
        if (problem is not null)
        {
            return StaffResult.Invalid(problem);
        }

        var me = access.RequiredPerson.StaffMemberId;
        var staffId = Guid.CreateVersion7();
        var temporary = username is null ? null : TemporaryPassword.Create();
        var passwordHash = temporary is null ? null : hasher.HashPassword(temporary);
        var pinHash = pin is null ? null : hasher.HashPin(staffId, pin);
        var now = clock.GetUtcNow();
        try
        {
            return await db.InTransactionAsync(
                async token =>
                {
                    var count = await db.Set<StaffMember>().CountAsync(token);
                    if (count >= MaxPeople)
                    {
                        return StaffResult.NotAllowed($"Ya hay {MaxPeople} personas. Edita a alguien que ya no trabaje aquí.");
                    }

                    AppUser? user = null;
                    if (username is not null)
                    {
                        if (await ExistsAsync(username, token))
                        {
                            return StaffResult.UsernameTaken;
                        }

                        user = NewUser(username, passwordHash!, now);
                        db.Add(user);
                    }

                    db.Add(new StaffMember
                    {
                        Id = staffId,
                        UserId = user?.Id,
                        Name = request.Name.Trim(),
                        Color = StaffColors.ForPosition(count),
                        Role = request.Role,
                        PinHash = pinHash,
                        CanRunSalesDay = request.CanRunSalesDay && request.Role == StaffRole.Cashier,
                        CreatedAt = now,
                    });
                    db.Add(new StaffChange
                    {
                        StaffMemberId = staffId,
                        ChangedById = me,
                        Kind = StaffChangeKind.Added,
                        NewRole = request.Role,
                        CreatedAt = now,
                    });
                    await db.SaveChangesAsync(token);
                    if (pinHash is not null)
                    {
                        await EnablePinAsync(token);
                    }

                    return StaffResult.With(new StaffCreated(staffId, temporary));
                },
                cancellationToken);
        }
        catch (DbUpdateException exception) when (IsUsernameTaken(exception))
        {
            return StaffResult.UsernameTaken;
        }
    }

    public async Task<StaffResult> UpdateAsync(Guid id, UpdateStaffRequest request, CancellationToken cancellationToken)
    {
        if (NameRules.FindProblem(request.Name, MaxNameLength) is { } problem)
        {
            return StaffResult.Invalid(problem);
        }

        var me = access.RequiredPerson.StaffMemberId;
        var now = clock.GetUtcNow();
        return await db.InTransactionAsync(
            async token =>
            {
                // Dos dueños quitándose el permiso a la vez dejarían al negocio sin nadie: se atiende uno por uno.
                await db.Database.ExecuteSqlAsync($"SELECT 1 FROM business WHERE id = {db.CurrentBusinessId} FOR UPDATE", token);
                if (!await db.Set<StaffMember>().AnyAsync(staff => staff.Id == me && staff.Active && staff.Role == StaffRole.Owner, token))
                {
                    return StaffResult.NotAllowed("Tu permiso cambió. Vuelve a entrar.");
                }

                var person = await db.Set<StaffMember>().SingleOrDefaultAsync(staff => staff.Id == id, token);
                if (person is null)
                {
                    return StaffResult.NotFound;
                }

                if (id == me && (request.Role != person.Role || !request.Active))
                {
                    return StaffResult.NotAllowed("No puedes quitarte tu propio permiso. Pídeselo a otro dueño.");
                }

                var canRunSalesDay = request.CanRunSalesDay && request.Role == StaffRole.Cashier;
                foreach (var kind in FindChanges(person, request.Role, request.Active, canRunSalesDay))
                {
                    var isRole = kind == StaffChangeKind.Role;
                    db.Add(new StaffChange
                    {
                        StaffMemberId = id,
                        ChangedById = me,
                        Kind = kind,
                        OldRole = isRole ? person.Role : null,
                        NewRole = isRole ? request.Role : null,
                        CreatedAt = now,
                    });
                }

                person.Name = request.Name.Trim();
                person.Role = request.Role;
                person.Active = request.Active;
                person.CanRunSalesDay = canRunSalesDay;
                await db.SaveChangesAsync(token);
                if (!request.Active)
                {
                    await EndSessionsAsync(id, null, now, token);
                }

                return StaffResult.Done;
            },
            cancellationToken);
    }

    /// <summary>Quién le dio o le quitó permisos a esa persona, de lo más nuevo a lo más viejo.</summary>
    public Task<StaffResult> ListChangesAsync(Guid id, CancellationToken cancellationToken) =>
        db.InTransactionAsync(
            async token =>
            {
                if (!await db.Set<StaffMember>().AnyAsync(staff => staff.Id == id, token))
                {
                    return StaffResult.NotFound;
                }

                var changes = await (
                    from change in db.Set<StaffChange>()
                    join author in db.Set<StaffMember>() on change.ChangedById equals author.Id
                    where change.StaffMemberId == id
                    orderby change.CreatedAt descending, change.Id
                    select new StaffChangeItem(change.Id, change.Kind, change.OldRole, change.NewRole, author.Name, change.CreatedAt))
                    .Take(MaxChanges)
                    .ToListAsync(token);
                return StaffResult.With(changes);
            },
            cancellationToken);

    public async Task<StaffResult> GiveUserAsync(Guid id, string requestedUsername, CancellationToken cancellationToken)
    {
        var username = UsernameRules.Normalize(requestedUsername);
        if (UsernameRules.FindProblem(username) is { } problem)
        {
            return StaffResult.Invalid(problem);
        }

        var temporary = TemporaryPassword.Create();
        var passwordHash = hasher.HashPassword(temporary);
        var now = clock.GetUtcNow();
        try
        {
            return await db.InTransactionAsync(
                async token =>
                {
                    var person = await db.Set<StaffMember>().SingleOrDefaultAsync(staff => staff.Id == id, token);
                    if (person is null)
                    {
                        return StaffResult.NotFound;
                    }

                    if (person.UserId is not null)
                    {
                        return StaffResult.NotAllowed("Esta persona ya tiene usuario.");
                    }

                    if (await ExistsAsync(username, token))
                    {
                        return StaffResult.UsernameTaken;
                    }

                    var user = NewUser(username, passwordHash, now);
                    db.Add(user);
                    person.UserId = user.Id;
                    await db.SaveChangesAsync(token);
                    return StaffResult.With(new TemporaryPasswordResponse(temporary));
                },
                cancellationToken);
        }
        catch (DbUpdateException exception) when (IsUsernameTaken(exception))
        {
            return StaffResult.UsernameTaken;
        }
    }

    public async Task<StaffResult> ResetPasswordAsync(Guid id, CancellationToken cancellationToken)
    {
        var target = await db.InTransactionAsync(
            token => (
                from staff in db.Set<StaffMember>()
                join user in db.Set<AppUser>() on staff.UserId equals user.Id into users
                from user in users.DefaultIfEmpty()
                where staff.Id == id
                select new { staff.Role, staff.UserId, IsPlatformAdmin = user != null && user.IsPlatformAdmin }).SingleOrDefaultAsync(token),
            cancellationToken);
        if (target is null)
        {
            return StaffResult.NotFound;
        }

        if (target.UserId is not { } userId)
        {
            return StaffResult.NotAllowed("Esta persona no tiene usuario.");
        }

        // El usuario vale en toda la plataforma. Cambiar su contraseña desde aquí abriría también sus otros negocios.
        var worksElsewhere = (await memberships.OfUserAsync(userId, cancellationToken)).Exists(option => option.BusinessId != access.BusinessId);
        if (target.Role == StaffRole.Owner || target.IsPlatformAdmin || worksElsewhere)
        {
            return StaffResult.NotAllowed("Esta contraseña no se puede restablecer desde aquí. Escríbenos y te ayudamos.");
        }

        var temporary = TemporaryPassword.Create();
        await passwords.ChangeAsync(userId, temporary, isTemporary: true, cancellationToken);
        return StaffResult.With(new TemporaryPasswordResponse(temporary));
    }

    public async Task<StaffResult> SetPinAsync(Guid id, string pin, CancellationToken cancellationToken)
    {
        if (PinRules.FindProblem(pin) is { } problem)
        {
            return StaffResult.Invalid(problem);
        }

        if (!await pins.SetAsync(id, pin, cancellationToken))
        {
            return StaffResult.NotFound;
        }

        await db.InTransactionAsync(EnablePinAsync, cancellationToken);
        return StaffResult.Done;
    }

    public async Task<StaffResult> RemovePinAsync(Guid id, CancellationToken cancellationToken) =>
        await pins.SetAsync(id, null, cancellationToken) ? StaffResult.Done : StaffResult.NotFound;

    /// <summary>Cierra lo que esa persona tenga abierto, menos la sesión desde donde se pide.</summary>
    public Task<StaffResult> SignOutAsync(Guid id, CancellationToken cancellationToken)
    {
        var current = access.RequiredPerson.SessionId;
        var now = clock.GetUtcNow();
        return db.InTransactionAsync(
            async token =>
            {
                if (!await db.Set<StaffMember>().AnyAsync(staff => staff.Id == id, token))
                {
                    return StaffResult.NotFound;
                }

                await EndSessionsAsync(id, current, now, token);
                return StaffResult.Done;
            },
            cancellationToken);
    }

    /// <summary>Al dejar la caja se pierde el permiso de abrir y cortar: eso ya lo dice el cambio de puesto.</summary>
    private static IEnumerable<StaffChangeKind> FindChanges(StaffMember person, StaffRole role, bool active, bool canRunSalesDay)
    {
        if (role != person.Role)
        {
            yield return StaffChangeKind.Role;
        }

        if (canRunSalesDay != person.CanRunSalesDay && role == StaffRole.Cashier)
        {
            yield return canRunSalesDay ? StaffChangeKind.SalesDayOn : StaffChangeKind.SalesDayOff;
        }

        if (active != person.Active)
        {
            yield return active ? StaffChangeKind.AccessOn : StaffChangeKind.AccessOff;
        }
    }

    private Task<bool> ExistsAsync(string username, CancellationToken cancellationToken) =>
        db.Set<AppUser>().AnyAsync(user => user.Username == username, cancellationToken);

    private Task<int> EndSessionsAsync(Guid staffMemberId, Guid? exceptSessionId, DateTimeOffset now, CancellationToken cancellationToken) =>
        db.Set<UserSession>()
            .Where(session => session.StaffMemberId == staffMemberId && session.RevokedAt == null && session.Id != exceptSessionId)
            .ExecuteUpdateAsync(set => set.SetProperty(session => session.RevokedAt, now), cancellationToken);

    /// <summary>Dar un PIN es querer usarlo: no se pide además encender un ajuste.</summary>
    private Task<int> EnablePinAsync(CancellationToken cancellationToken) =>
        db.Set<Business>()
            .Where(business => !business.PinEnabled)
            .ExecuteUpdateAsync(set => set.SetProperty(business => business.PinEnabled, true), cancellationToken);

    private static AppUser NewUser(string username, string passwordHash, DateTimeOffset now) => new()
    {
        Username = username,
        PasswordHash = passwordHash,
        MustChangePassword = true,
        PasswordChangedAt = now,
        CreatedAt = now,
    };

    private static bool IsUsernameTaken(DbUpdateException exception) =>
        exception.InnerException is PostgresException { ConstraintName: "ix_app_user_username" };
}
