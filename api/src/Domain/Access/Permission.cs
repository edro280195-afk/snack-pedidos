namespace SnackPedidos.Domain.Access;

/// <summary>Lo que una persona puede hacer. Corresponde a la tabla 3.5 de la especificación.</summary>
public enum Permission
{
    Sell,
    Prepare,
    EditOrders,
    Refund,
    RunSalesDay,
    SeeDifference,
    MoveCash,
    CountSupplies,

    /// <summary>Menú, fotos, insumos, proveedores y horarios.</summary>
    ManageOperation,

    SeeReports,

    /// <summary>Personas, equipos, ajustes y plan.</summary>
    ManageBusiness,
}
