namespace SnackPedidos.Infrastructure.Persistence;

/// <summary>Negocio de la operación actual. Sale de la credencial, nunca de un dato que mande el cliente.</summary>
public interface IBusinessContext
{
    Guid? BusinessId { get; }
}

public sealed class BusinessContext : IBusinessContext
{
    public Guid? BusinessId { get; private set; }

    /// <summary>Fija el negocio una sola vez. Cambiarlo a media operación mezclaría datos.</summary>
    public void Use(Guid businessId)
    {
        if (businessId == Guid.Empty)
        {
            throw new ArgumentException("El negocio no puede estar vacío.", nameof(businessId));
        }

        if (BusinessId is { } current && current != businessId)
        {
            throw new InvalidOperationException("Esta operación ya pertenece a otro negocio.");
        }

        BusinessId = businessId;
    }
}
