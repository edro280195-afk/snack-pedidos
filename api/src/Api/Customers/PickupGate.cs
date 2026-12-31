using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Schedules;
using SnackPedidos.Api.Stores;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Infrastructure.Persistence;

namespace SnackPedidos.Api.Customers;

/// <summary>Si una tienda puede recibir pedidos en este momento.</summary>
internal static class PickupGate
{
    /// <summary>
    /// Pide lo mismo que promete su página: que la tienda se vea, que reciba pedidos, que esté en horario y que haya
    /// alguien viendo el mostrador o que se pueda despertar. Sin eso, el cliente esperaría una respuesta que nadie va a dar.
    /// </summary>
    /// <returns>Nulo si puede, o el motivo por el que no.</returns>
    public static async Task<Rejection?> FindProblemAsync(
        AppDbContext db, Business business, Storefront? front, PlanTerms terms, DateTimeOffset now, IReadOnlyList<OpeningView> upcoming,
        CancellationToken cancellationToken)
    {
        if (front is not { TakesOrders: true } || StoreDirectory.VisibilityOf(business, front.Listed, now, terms) != StoreVisibility.Visible)
        {
            return Rejections.PickupsOff;
        }

        // Si no puso su horario, basta con que la caja esté abierta.
        var isOpen = upcoming.Count == 0 || upcoming[0].OpensAt <= now;
        return isOpen
            && await db.Set<SalesDay>().AnyAsync(day => day.ClosedAt == null && !day.IsPractice, cancellationToken)
            && await CustomerMenu.CanCounterAnswerAsync(db, now, cancellationToken)
                ? null
                : Rejections.PickupsAway;
    }
}
