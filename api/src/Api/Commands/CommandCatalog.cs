using System.Text.Json;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Api.Commands;

/// <param name="Permission">Vacío: cualquiera que trabaje en el negocio.</param>
/// <param name="Devices">Equipos desde los que se acepta. "Sin internet" solo funciona si el mostrador manda en lo suyo.</param>
public sealed record CommandDefinition(
    string Type,
    Permission? Permission,
    IReadOnlyList<DeviceRole> Devices,
    Func<CommandScope, JsonElement, CancellationToken, Task<Rejection?>> ApplyAsync);

/// <summary>Los 22 cambios que existen. No hay otra forma de modificar un pedido o la caja.</summary>
public static class CommandCatalog
{
    private static readonly DeviceRole[] Counter = [DeviceRole.Counter];
    private static readonly DeviceRole[] CounterAndKitchen = [DeviceRole.Counter, DeviceRole.Kitchen];
    private static readonly DeviceRole[] AllButTv = [DeviceRole.Counter, DeviceRole.Kitchen, DeviceRole.Admin];

    public static IReadOnlyDictionary<string, CommandDefinition> All { get; } = new[]
    {
        Define<DayOpenPayload>("day.open", Permission.RunSalesDay, Counter, DayCommands.OpenAsync),
        Define<DayClosePayload>("day.close", Permission.RunSalesDay, Counter, DayCommands.CloseAsync),
        Define<CashMovePayload>("cash.move", Permission.MoveCash, Counter, DayCommands.MoveCashAsync),
        Define<CashSettlePayload>("cash.settle", Permission.MoveCash, Counter, DayCommands.SettleCashAsync),
        Define<OrderCreatePayload>("order.create", Permission.Sell, Counter, OrderCommands.CreateAsync),
        Define<OrderAddItemsPayload>("order.addItems", Permission.EditOrders, Counter, OrderCommands.AddItemsAsync),
        Define<OrderPayload>("order.deliver", Permission.Sell, Counter, OrderCommands.DeliverAsync),
        Define<OrderPayload>("order.undoDeliver", Permission.Sell, Counter, OrderCommands.UndoDeliverAsync),
        Define<OrderCancelPayload>("order.cancel", Permission.EditOrders, Counter, OrderCommands.CancelAsync),
        Define<OrderPayload>("order.undoCancel", Permission.EditOrders, Counter, OrderCommands.UndoCancelAsync),
        Define<ItemSetDonePayload>("item.setDone", Permission.Prepare, CounterAndKitchen, OrderCommands.SetDoneAsync),
        Define<ItemUpdatePayload>("item.update", Permission.EditOrders, Counter, OrderCommands.UpdateItemAsync),
        Define<ItemCancelPayload>("item.cancel", Permission.EditOrders, Counter, OrderCommands.CancelItemAsync),
        Define<OrderItemPayload>("item.undoCancel", Permission.EditOrders, Counter, OrderCommands.UndoCancelItemAsync),
        Define<OrderItemPayload>("item.ackCancel", Permission.Prepare, CounterAndKitchen, OrderCommands.AcknowledgeCancelAsync),
        Define<RequestResolvePayload>("request.resolve", Permission.Prepare, CounterAndKitchen, OrderCommands.ResolveRequestAsync),
        Define<PickupAcceptPayload>("pickup.accept", Permission.Sell, Counter, PickupCommands.AcceptAsync),
        Define<PickupRejectPayload>("pickup.reject", Permission.Sell, Counter, PickupCommands.RejectAsync),
        Define<PaymentAddPayload>("payment.add", Permission.Sell, Counter, OrderCommands.AddPaymentAsync),
        Define<PaymentVerifyPayload>("payment.verify", Permission.Sell, Counter, OrderCommands.VerifyPaymentAsync),
        Define<ProductSetAvailablePayload>("product.setAvailable", Permission.CountSupplies, AllButTv, ShopCommands.SetAvailableAsync),
        Define<AttendanceMarkPayload>("attendance.mark", null, AllButTv, ShopCommands.MarkAttendanceAsync),
    }.ToDictionary(definition => definition.Type, StringComparer.Ordinal);

    private static CommandDefinition Define<TPayload>(
        string type,
        Permission? permission,
        DeviceRole[] devices,
        Func<CommandScope, TPayload, CancellationToken, Task<Rejection?>> apply)
        where TPayload : class =>
        new(type, permission, devices, async (scope, json, cancellationToken) =>
        {
            TPayload? payload;
            try
            {
                payload = json.Deserialize<TPayload>(CommandJson.Options);
            }
            catch (JsonException)
            {
                return Rejections.InvalidPayload;
            }

            return payload is null ? Rejections.InvalidPayload : await apply(scope, payload, cancellationToken);
        });
}
