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

        // Sin esto, cualquiera podría registrar la entrada de un compañero que todavía no llega. Sin internet lo revisó la
        // tableta, y el dueño lo ve como "Sin confirmar".
        var confirmed = await scope.WasSignedInAsync(cancellationToken);
        if (!confirmed && !payload.Offline)
        {
            return Rejections.SignInRequired;
        }

        var open = await scope.Db.Set<Attendance>().SingleOrDefaultAsync(
            entity => entity.StaffMemberId == scope.Person.Id
                && entity.CheckOutAt == null
                && !entity.MissingCheckOut
                && entity.RemovedAt == null,
            cancellationToken);
        var isWorking = open is not null && AttendanceRules.IsWorking(open.CheckInAt, scope.At);
        if (payload.Kind == AttendanceKind.Out)
        {
            if (!isWorking)
            {
                return Rejections.NotCheckedIn;
            }

            open!.CheckOutAt = scope.At > open.CheckInAt ? scope.At : open.CheckInAt;
            open.CheckOutConfirmed = confirmed;
            return null;
        }

        if (isWorking)
        {
            return Rejections.AlreadyCheckedIn;
        }

        // La de antes se quedó sin salida. Se marca primero: la base no acepta dos abiertas ni por un instante.
        if (open is not null)
        {
            open.MissingCheckOut = true;
            await scope.Db.SaveChangesAsync(cancellationToken);
        }

        scope.Db.Add(new Attendance
        {
            Id = payload.AttendanceId,
            StaffMemberId = scope.Person.Id,
            CheckInAt = scope.At,
            CheckInConfirmed = confirmed,
        });
        return null;
    }
}
