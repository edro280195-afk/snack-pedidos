namespace SnackPedidos.Domain.Common;

/// <summary>Todo lo que pertenece a un negocio. Su aislamiento se aplica en la app y en la base.</summary>
public interface IBusinessOwned
{
    Guid BusinessId { get; set; }
}

public abstract class BusinessEntity : Entity, IBusinessOwned
{
    public Guid BusinessId { get; set; }
}
