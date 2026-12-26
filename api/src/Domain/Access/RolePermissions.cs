using SnackPedidos.Domain.Platform;

namespace SnackPedidos.Domain.Access;

public static class RolePermissions
{
    public static bool Allows(StaffRole role, Permission permission, bool cashierCanRefund, bool cashierSeesDifference) =>
        role switch
        {
            StaffRole.Owner => true,
            StaffRole.Manager => permission != Permission.ManageBusiness,
            StaffRole.Cashier => permission switch
            {
                Permission.Refund => cashierCanRefund,
                Permission.SeeDifference => cashierSeesDifference,
                Permission.ManageOperation or Permission.SeeReports or Permission.ManageBusiness => false,
                _ => true,
            },
            StaffRole.Kitchen => permission is Permission.Prepare or Permission.CountSupplies,
            _ => false,
        };

    public static Permission[] For(StaffRole role, bool cashierCanRefund, bool cashierSeesDifference) =>
        [.. Enum.GetValues<Permission>().Where(permission => Allows(role, permission, cashierCanRefund, cashierSeesDifference))];
}
