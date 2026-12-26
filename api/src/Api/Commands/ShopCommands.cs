using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Catalog;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Schedules;

namespace SnackPedidos.Api.Commands;

/// <summary>Lo que no toca un pedido: agotados y asistencia.</summary>
internal static class ShopCommands
{
    public static async Task<Rejection?> SetAvailableAsync(
        CommandScope scope, ProductSetAvailablePayload payload, CancellationToken cancellationToken)
    {
        var product = await scope.Db.Set<Product>()
            .SingleOrDefaultAsync(entity => entity.Id == payload.ProductId && entity.Active, cancellationToken);
        if (product is null)
        {
            return Rejections.ProductNotFound;
        }

        product.Available = payload.Available;
        scope.CatalogChanged = true;
        return null;
    }

    public static async Task<Rejection?> MarkAttendanceAsync(
        CommandScope scope, AttendanceMarkPayload payload, CancellationToken cancellationToken)
    {
        if (payload.AttendanceId == Guid.Empty)
        {
            return Rejections.InvalidPayload;
        }

        // Sin esto, cualquiera podría registrar la entrada de un compañero que todavía no llega.
        if (!await scope.WasSignedInAsync(cancellationToken))
        {
            return Rejections.SignInRequired;
        }

        var open = await scope.Db.Set<Attendance>()
            .SingleOrDefaultAsync(entity => entity.StaffMemberId == scope.Person.Id && entity.CheckOutAt == null, cancellationToken);
        if (payload.Kind == AttendanceKind.In)
        {
            if (open is not null)
            {
                return Rejections.AlreadyCheckedIn;
            }

            scope.Db.Add(new Attendance { Id = payload.AttendanceId, StaffMemberId = scope.Person.Id, CheckInAt = scope.At });
            return null;
        }

        if (open is null)
        {
            return Rejections.NotCheckedIn;
        }

        open.CheckOutAt = scope.At > open.CheckInAt ? scope.At : open.CheckInAt;
        return null;
    }
}
