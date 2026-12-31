namespace SnackPedidos.Domain.Customers;

public enum PickupStatus
{
    Pending,
    Accepted,

    /// <summary>La tienda no pudo.</summary>
    Rejected,

    /// <summary>Nadie contestó a tiempo.</summary>
    Expired,

    /// <summary>El cliente se arrepintió.</summary>
    Cancelled,
}
