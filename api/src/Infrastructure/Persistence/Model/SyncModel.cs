using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sync;

namespace SnackPedidos.Infrastructure.Persistence.Model;

internal static class SyncModel
{
    public static void Configure(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<ProcessedCommand>(command =>
        {
            command.BelongsTo<Device>(nameof(ProcessedCommand.DeviceId));
            command.BelongsTo<StaffMember>(nameof(ProcessedCommand.StaffMemberId));

            // Único por negocio: así uno nunca recibe el resultado guardado de otro.
            command.HasIndex(entity => new { entity.BusinessId, entity.CommandId }).IsUnique();
            command.Property(entity => entity.Result).HasColumnType("jsonb");
        });

        modelBuilder.Entity<ConnectivityEvent>().BelongsTo<Device>(nameof(ConnectivityEvent.DeviceId));
    }
}
