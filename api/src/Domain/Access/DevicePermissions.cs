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
        // Abrir y cerrar caja piden la confirmación en su propio comando, porque sin internet se aceptan y quedan marcados.
        DeviceRole.Counter => permission == Permission.RunSalesDay
            || RolePermissions.Allows(StaffRole.Cashier, permission, CashierGrants.None),
        DeviceRole.Kitchen => RolePermissions.Allows(StaffRole.Kitchen, permission, CashierGrants.None),
        _ => false,
    };
}
