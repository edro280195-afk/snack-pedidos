namespace SnackPedidos.Domain.Access;

/// <summary>
/// Lo que se le puede dar de más a quien trabaja en caja. Devolver y ver la diferencia es un ajuste del negocio; abrir caja
/// y hacer corte se le da a cada persona por su nombre, para que siempre se sepa quién responde por el dinero.
/// </summary>
public readonly record struct CashierGrants(bool CanRefund, bool SeesDifference, bool RunsSalesDay)
{
    public static readonly CashierGrants None;
}
