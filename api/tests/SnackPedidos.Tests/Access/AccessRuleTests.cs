using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;

namespace SnackPedidos.Tests.Access;

public sealed class AccessRuleTests
{
    [Theory]
    [InlineData("corta1")]
    [InlineData("12345678")]
    [InlineData("19901225")]
    [InlineData("password")]
    [InlineData("Password123!")]
    [InlineData("contraseña1")]
    [InlineData("aaaaaaaab")]
    [InlineData("qwertyuiop")]
    [InlineData("marisol.luna2027")]
    public void Rechaza_contrasenas_faciles(string password) => Assert.NotNull(PasswordRules.FindProblem(password, "marisol.luna"));

    [Theory]
    [InlineData("mango con chile")]
    [InlineData("Tres-Vasos-7")]
    [InlineData("k9x-ptr-2mv")]
    public void Acepta_contrasenas_buenas_sin_exigir_simbolos(string password) => Assert.Null(PasswordRules.FindProblem(password, "marisol.luna"));

    [Theory]
    [InlineData("1234")]
    [InlineData("4321")]
    [InlineData("0000")]
    [InlineData("6789")]
    [InlineData("1212")]
    [InlineData("123")]
    [InlineData("12345")]
    [InlineData("12a4")]
    [InlineData("١٢٣٥")]
    public void Rechaza_pin_obvio_o_mal_escrito(string pin) => Assert.NotNull(PinRules.FindProblem(pin));

    [Fact]
    public void Acepta_un_pin_normal() => Assert.Null(PinRules.FindProblem("4826"));

    [Theory]
    [InlineData("api")]
    [InlineData("Elotes")]
    [InlineData("-elotes")]
    [InlineData("elotes--luna")]
    [InlineData("el")]
    public void Rechaza_enlaces_reservados_o_mal_escritos(string slug) => Assert.NotNull(SlugRules.FindProblem(slug));

    /// <summary>Tabla 3.5 de la especificación, columna por columna: dueño, encargado, caja y cocina.</summary>
    [Theory]
    [InlineData(Permission.Sell, true, true, true, false)]
    [InlineData(Permission.Prepare, true, true, true, true)]
    [InlineData(Permission.EditOrders, true, true, true, false)]
    [InlineData(Permission.Refund, true, true, false, false)]
    [InlineData(Permission.RunSalesDay, true, true, false, false)]
    [InlineData(Permission.SeeDifference, true, true, false, false)]
    [InlineData(Permission.MoveCash, true, true, true, false)]
    [InlineData(Permission.CountSupplies, true, true, true, true)]
    [InlineData(Permission.ManageOperation, true, true, false, false)]
    [InlineData(Permission.SeeReports, true, true, false, false)]
    [InlineData(Permission.ManageBusiness, true, false, false, false)]
    public void Cada_rol_puede_lo_que_dice_la_tabla(Permission permission, bool owner, bool manager, bool cashier, bool kitchen)
    {
        bool[] expected = [owner, manager, cashier, kitchen];
        StaffRole[] roles = [StaffRole.Owner, StaffRole.Manager, StaffRole.Cashier, StaffRole.Kitchen];

        Assert.Equal(expected, roles.Select(role => RolePermissions.Allows(role, permission, CashierGrants.None)));
    }

    [Fact]
    public void Cada_permiso_extra_amplia_solo_lo_suyo_y_solo_a_caja()
    {
        (Permission Permission, CashierGrants Grants)[] extras =
        [
            (Permission.Refund, CashierGrants.None with { CanRefund = true }),
            (Permission.SeeDifference, CashierGrants.None with { SeesDifference = true }),
            (Permission.RunSalesDay, CashierGrants.None with { RunsSalesDay = true }),
        ];
        var usual = RolePermissions.For(StaffRole.Cashier, CashierGrants.None);
        foreach (var (permission, grants) in extras)
        {
            Assert.Equal(usual.Append(permission).Order(), RolePermissions.For(StaffRole.Cashier, grants).Order());
            Assert.Equal([Permission.Prepare, Permission.CountSupplies], RolePermissions.For(StaffRole.Kitchen, grants));
        }
    }

    [Fact]
    public void Todo_permiso_esta_en_la_tabla_probada()
    {
        var tested = typeof(AccessRuleTests)
            .GetMethod(nameof(Cada_rol_puede_lo_que_dice_la_tabla))!
            .GetCustomAttributes(typeof(InlineDataAttribute), false)
            .Cast<InlineDataAttribute>()
            .Select(data => (Permission)data.Data[0]!);

        Assert.Equal(Enum.GetValues<Permission>().Order(), tested.Order());
    }
}
