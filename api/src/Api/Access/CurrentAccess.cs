using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;

namespace SnackPedidos.Api.Access;

public sealed record AccessPerson(
    Guid StaffMemberId,
    Guid SessionId,
    Guid? UserId,
    string Name,
    string? Color,
    StaffRole Role,
    SignInMethod Method,
    bool HasUser,
    bool HasPin,
    bool MustChangePassword,
    bool CanRunSalesDay);

public sealed record AccessDevice(Guid Id, string Name, DeviceRole Role, string? Letter);

public sealed record AccessBusiness(
    Guid Id,
    string Name,
    string Slug,
    string Timezone,
    bool PinEnabled,
    bool CashierCanRefund,
    bool CashierSeesDifference,
    PlanState Plan,
    bool IsPractice,
    int OnboardingStep);

/// <summary>Quién llama, desde qué equipo y de qué negocio. Todo sale de las credenciales, nunca de lo que mande el cliente.</summary>
public sealed class CurrentAccess
{
    public AccessBusiness? Business { get; private set; }
    public AccessDevice? Device { get; private set; }
    public AccessPerson? Person { get; private set; }

    public Guid BusinessId => Business?.Id ?? throw new InvalidOperationException("Esta operación necesita un negocio.");

    public AccessBusiness RequiredBusiness => Business ?? throw new InvalidOperationException("Esta operación necesita un negocio.");

    public AccessPerson RequiredPerson => Person ?? throw new InvalidOperationException("Esta operación necesita una persona.");

    public AccessDevice RequiredDevice => Device ?? throw new InvalidOperationException("Esta operación necesita un equipo.");

    public void Set(AccessBusiness business, AccessDevice? device, AccessPerson? person)
    {
        Business = business;
        Device = device;
        Person = person;
    }

    public bool Can(Permission permission) =>
        Person is { } person && Business is { } business
        && RolePermissions.Allows(
            person.Role, permission, new CashierGrants(business.CashierCanRefund, business.CashierSeesDifference, person.CanRunSalesDay));
}
