using SnackPedidos.Domain.Common;

namespace SnackPedidos.Domain.Sync;

public sealed class ConnectivityEvent : BusinessEntity
{
    public Guid DeviceId { get; set; }
    public DateTimeOffset WentOfflineAt { get; set; }
    public DateTimeOffset CameBackAt { get; set; }
    public int PendingCommands { get; set; }
}
