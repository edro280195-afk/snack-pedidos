using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Supplies;

/// <summary>Aviso calculado por la app. No cambia nada hasta que una persona responde.</summary>
public sealed class StockAlert : BusinessEntity
{
    public Guid SupplyId { get; set; }
    public StockAlertLevel Level { get; set; }

    /// <summary>Lo que debería haber en el estante: es lo que se pregunta.</summary>
    public decimal Estimated { get; set; }

    /// <summary>De eso, lo que ya necesitan los pedidos que faltan de preparar.</summary>
    public decimal Reserved { get; set; }

    public StockAlertState State { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid? ResolvedBy { get; set; }
    public DateTimeOffset? ResolvedAt { get; set; }

    /// <summary>Dejó de aplicar. Mientras esté vacío es el aviso vigente de ese insumo, y solo hay uno.</summary>
    public DateTimeOffset? ClearedAt { get; set; }
}
