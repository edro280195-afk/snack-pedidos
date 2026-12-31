using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Customers;

/// <summary>
/// Alguien de quien la tienda ya no recibe pedidos por la app, casi siempre porque no pasó por uno o porque era broma. Vale
/// para su celular y para su teléfono: cambiar de navegador o borrar sus datos no lo quita. Lleva el identificador de lo
/// que pidió, para poder deshacerlo.
/// </summary>
public sealed class CustomerBlock : BusinessEntity
{
    /// <summary>Vacío si después borró sus datos.</summary>
    public Guid? VisitorId { get; set; }

    /// <summary>Huella del teléfono: sirve para reconocerlo, no para leerlo.</summary>
    public required string PhoneHash { get; set; }

    /// <summary>El nombre que dio entonces, para que el dueño sepa a quién perdona.</summary>
    public string? CustomerName { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public Guid CreatedBy { get; set; }
}
