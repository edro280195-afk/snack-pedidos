using SnackPedidos.Domain.Platform;

namespace SnackPedidos.Domain.Access;

/// <summary>
/// Lo que un equipo permite por sí solo, cuando el servidor no puede confirmar que la persona haya entrado en él:
/// un cambio hecho sin internet. Lo delicado, como devolver dinero, siempre exige esa confirmación.
/// </summary>
public static class DevicePermissions
{
    public static bool Allows(DeviceRole device, Permission permission) => device switch
    {
        DeviceRole.Counter => RolePermissions.Allows(StaffRole.Cashier, permission, cashierCanRefund: false, cashierSeesDifference: false),
        DeviceRole.Kitchen => RolePermissions.Allows(StaffRole.Kitchen, permission, cashierCanRefund: false, cashierSeesDifference: false),
        _ => false,
    };
}
