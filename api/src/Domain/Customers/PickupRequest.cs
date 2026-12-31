using SnackPedidos.Domain.Common;
using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Domain.Customers;

/// <summary>
/// Lo que alguien ordenó desde la app para pasar a recogerlo. No es un pedido hasta que la tienda lo acepta: antes de eso
/// no lleva número, no llega a cocina y no cuenta en la caja. El pedido nace con este mismo identificador y este mismo
/// enlace, así que el cliente no cambia de página.
/// </summary>
public sealed class PickupRequest : BusinessEntity
{
    public const int MaxItems = 20;
    public const int MinMinutes = 5;
    public const int MaxMinutes = 120;

    /// <summary>Lo que tiene la tienda para contestar.</summary>
    public static readonly TimeSpan Patience = TimeSpan.FromMinutes(5);

    public Guid SalesDayId { get; set; }

    /// <summary>El celular que lo pidió. Vacío si después borró sus datos.</summary>
    public Guid? VisitorId { get; set; }

    public required string PublicToken { get; set; }

    public string? CustomerName { get; set; }

    /// <summary>Para que la tienda confirme antes de prepararlo. Se borra con el corte de caja.</summary>
    public string? Phone { get; set; }

    /// <summary>Huella del teléfono. Dice si ya había pedido aquí sin guardar el número.</summary>
    public required string PhoneHash { get; set; }

    /// <summary>Copia de lo que decía el menú, con el precio que se le enseñó.</summary>
    public required IReadOnlyList<NewItem> Items { get; set; }

    public decimal Total { get; set; }

    public PickupStatus Status { get; set; }

    public string? RejectReason { get; set; }

    /// <summary>A qué hora dijo la tienda que estaría.</summary>
    public DateTimeOffset? PromisedAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    public DateTimeOffset? ResolvedAt { get; set; }

    public Guid? ResolvedBy { get; set; }

    /// <summary>Cuándo se le mandó la respuesta a su celular.</summary>
    public DateTimeOffset? NotifiedAt { get; set; }

    public static bool AreMinutesValid(int minutes) => minutes is >= MinMinutes and <= MaxMinutes;

    public Rejection? Accept(int minutes, Guid staffMemberId, DateTimeOffset at)
    {
        if (FindProblem(at) is { } problem)
        {
            return problem;
        }

        Resolve(PickupStatus.Accepted, at, staffMemberId);
        PromisedAt = at.AddMinutes(minutes);
        return null;
    }

    public Rejection? Reject(string? reason, Guid staffMemberId, DateTimeOffset at)
    {
        if (FindProblem(at) is { } problem)
        {
            return problem;
        }

        if (string.IsNullOrWhiteSpace(reason))
        {
            return Rejections.ReasonMissing;
        }

        Resolve(PickupStatus.Rejected, at, staffMemberId);
        RejectReason = reason;
        return null;
    }

    /// <summary>El cliente se arrepintió. Si la tienda ya contestó, hay que hablarlo con ella.</summary>
    public Rejection? Cancel(DateTimeOffset at)
    {
        if (Status == PickupStatus.Cancelled)
        {
            return null;
        }

        if (FindProblem(at) is { } problem)
        {
            return problem;
        }

        Resolve(PickupStatus.Cancelled, at, staffMemberId: null);
        return null;
    }

    public void Expire() => Resolve(PickupStatus.Expired, ExpiresAt, staffMemberId: null);

    private Rejection? FindProblem(DateTimeOffset at) => Status switch
    {
        PickupStatus.Pending => at >= ExpiresAt ? Rejections.PickupExpired : null,
        PickupStatus.Expired => Rejections.PickupExpired,
        PickupStatus.Cancelled => Rejections.PickupCancelled,
        _ => Rejections.PickupResolved,
    };

    private void Resolve(PickupStatus status, DateTimeOffset at, Guid? staffMemberId)
    {
        Status = status;
        ResolvedAt = at;
        ResolvedBy = staffMemberId;
    }
}
