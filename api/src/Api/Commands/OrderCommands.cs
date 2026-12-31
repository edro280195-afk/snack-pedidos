using Microsoft.EntityFrameworkCore;
using SnackPedidos.Domain.Access;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;

namespace SnackPedidos.Api.Commands;

/// <summary>Pedidos, sus productos y sus pagos. Las reglas están en <see cref="OrderTicket"/>.</summary>
internal static class OrderCommands
{
    public static async Task<Rejection?> CreateAsync(CommandScope scope, OrderCreatePayload payload, CancellationToken cancellationToken)
    {
        if (payload.OrderId == Guid.Empty || payload.Folio <= 0 || !PublicToken.IsValid(payload.PublicToken)
            || !CommandText.TryClean(payload.CustomerName, CommandText.MaxCustomerName, out var customerName)
            || !(payload.FolioLetter is null || CounterLetters.IsValid(payload.FolioLetter))
            || !TryReadPayments(payload.Payments, out var payments))
        {
            return Rejections.InvalidPayload;
        }

        // La venta ya ocurrió. Si el día en que se tomó ya se cortó, o se unió al de otro mostrador, entra al que está abierto.
        if (await scope.FindOpenDayAsync(cancellationToken) is not { } day)
        {
            return Rejections.DayNotOpen;
        }

        var orders = scope.Db.Set<CustomerOrder>();
        if (await orders.AnyAsync(order => order.Id == payload.OrderId, cancellationToken))
        {
            return Rejections.OrderAlreadyExists;
        }

        var (items, rejection) = await MenuLookup.ReadItemsAsync(scope.Db, payload.Items, cancellationToken);
        if (rejection is not null)
        {
            return rejection;
        }

        var folio = await FindFreeFolioAsync(scope, day.Id, payload.Folio, payload.FolioLetter, cancellationToken);
        var actor = await scope.GetActorAsync(cancellationToken);
        var ticket = OrderTicket.Start(
            new NewOrder(payload.OrderId, day.Id, folio, payload.FolioLetter, payload.PublicToken, customerName, day.IsPractice), actor);
        if (ticket.AddItems(items, payments, day.Id, actor) is { } problem)
        {
            return problem;
        }

        scope.Folio = folio;
        scope.Save(ticket, saved => $"{Plural(saved.Items.Count)} por {CommandText.Money(saved.Total)}{DescribePayments(payments)}");
        return null;
    }

    /// <summary>El número choca si la tableta perdió su cuenta. La venta ya ocurrió: se queda, con el siguiente número libre.</summary>
    public static async Task<int> FindFreeFolioAsync(
        CommandScope scope, Guid salesDayId, int folio, string? letter, CancellationToken cancellationToken)
    {
        var orders = scope.Db.Set<CustomerOrder>().Where(order => order.SalesDayId == salesDayId);
        return await orders.AnyAsync(order => order.Folio == folio && order.FolioLetter == letter, cancellationToken)
            ? await orders.MaxAsync(order => order.Folio, cancellationToken) + 1
            : folio;
    }

    public static async Task<Rejection?> AddItemsAsync(CommandScope scope, OrderAddItemsPayload payload, CancellationToken cancellationToken)
    {
        if (!TryReadPayments(payload.Payments, out var payments))
        {
            return Rejections.InvalidPayload;
        }

        if (await scope.FindOpenDayAsync(cancellationToken) is not { } day)
        {
            return Rejections.DayNotOpen;
        }

        var actor = await scope.GetActorAsync(cancellationToken);
        var (items, rejection) = await MenuLookup.ReadItemsAsync(scope.Db, payload.Items, cancellationToken);
        return rejection ?? await scope.ChangeOrderAsync(
            payload.OrderId,
            ticket => ticket.AddItems(items, payments, day.Id, actor),
            ticket => $"Agregó {string.Join(", ", ticket.Items.TakeLast(items.Count).Select(CommandText.Name))}{DescribePayments(payments)}",
            cancellationToken);
    }

    public static Task<Rejection?> DeliverAsync(CommandScope scope, OrderPayload payload, CancellationToken cancellationToken) =>
        scope.ChangeOrderAsync(payload.OrderId, ticket => ticket.Deliver(scope.At), _ => "Entregó el pedido", cancellationToken);

    public static async Task<Rejection?> UndoDeliverAsync(CommandScope scope, OrderPayload payload, CancellationToken cancellationToken)
    {
        var day = await scope.FindOpenDayAsync(cancellationToken);
        return await scope.ChangeOrderAsync(
            payload.OrderId, ticket => ticket.UndoDeliver(day?.Id, scope.At), _ => "Deshizo la entrega", cancellationToken);
    }

    public static async Task<Rejection?> CancelAsync(CommandScope scope, OrderCancelPayload payload, CancellationToken cancellationToken) =>
        !CommandText.TryClean(payload.Reason, CommandText.MaxReason, out var reason)
            ? Rejections.InvalidPayload
            : await scope.ChangeOrderAsync(
                payload.OrderId, ticket => ticket.Cancel(reason, scope.At), _ => $"Canceló el pedido: {reason}", cancellationToken)
                ?? (payload.BlockCustomer ? await PickupCommands.BlockAsync(scope, payload.OrderId, cancellationToken) : null);

    public static async Task<Rejection?> UndoCancelAsync(CommandScope scope, OrderPayload payload, CancellationToken cancellationToken) =>
        await scope.ChangeOrderAsync(payload.OrderId, ticket => ticket.UndoCancel(scope.At), _ => "Recuperó el pedido", cancellationToken)
            ?? await PickupCommands.UnblockAsync(scope, payload.OrderId, cancellationToken);

    public static Task<Rejection?> SetDoneAsync(CommandScope scope, ItemSetDonePayload payload, CancellationToken cancellationToken) =>
        scope.ChangeOrderAsync(
            payload.OrderId,
            ticket => ticket.SetDone(payload.ItemId, payload.Done, scope.At),
            ticket => $"{(payload.Done ? "Hizo" : "Desmarcó")} {Name(ticket, payload.ItemId)}",
            cancellationToken);

    public static async Task<Rejection?> UpdateItemAsync(CommandScope scope, ItemUpdatePayload payload, CancellationToken cancellationToken)
    {
        var (options, rejection) = await MenuLookup.ReadOptionsAsync(scope.Db, [payload.OptionIds], cancellationToken);
        return rejection ?? await scope.ChangeOrderAsync(
            payload.OrderId,
            ticket => ticket.UpdateItem(payload.ItemId, payload.UnitPrice, [.. payload.OptionIds.Select(id => options[id])], scope.At),
            ticket =>
            {
                var line = ticket.Find(payload.ItemId)!;
                var now = OrderTicket.Describe(line.Options);
                return $"Cambió {line.Item.ProductName}: de {line.Item.PreviousSummary} a {now}";
            },
            cancellationToken);
    }

    public static async Task<Rejection?> CancelItemAsync(CommandScope scope, ItemCancelPayload payload, CancellationToken cancellationToken)
    {
        if (!CommandText.TryClean(payload.Reason, CommandText.MaxReason, out var reason))
        {
            return Rejections.InvalidPayload;
        }

        var canRefund = await scope.AllowsAsync(Permission.Refund, cancellationToken);
        var day = await scope.FindOpenDayAsync(cancellationToken);
        return await scope.ChangeOrderAsync(
            payload.OrderId,
            ticket => ticket.CancelItem(payload.ItemId, reason, canRefund, day?.Id, scope.At),
            ticket => $"Quitó {Name(ticket, payload.ItemId)}{(reason is null ? string.Empty : $": {reason}")}",
            cancellationToken);
    }

    public static Task<Rejection?> UndoCancelItemAsync(CommandScope scope, OrderItemPayload payload, CancellationToken cancellationToken) =>
        scope.ChangeOrderAsync(
            payload.OrderId,
            ticket => ticket.UndoCancelItem(payload.ItemId, scope.At),
            ticket => $"Recuperó {Name(ticket, payload.ItemId)}",
            cancellationToken);

    public static Task<Rejection?> AcknowledgeCancelAsync(CommandScope scope, OrderItemPayload payload, CancellationToken cancellationToken) =>
        scope.ChangeOrderAsync(
            payload.OrderId,
            ticket => ticket.AcknowledgeCancel(payload.ItemId, scope.At),
            ticket => $"Vio que se canceló {Name(ticket, payload.ItemId)}",
            cancellationToken);

    public static async Task<Rejection?> ResolveRequestAsync(
        CommandScope scope, RequestResolvePayload payload, CancellationToken cancellationToken) =>
        !CommandText.TryClean(payload.Reason, CommandText.MaxReason, out var reason)
            ? Rejections.InvalidPayload
            : await scope.ChangeOrderAsync(
                payload.OrderId,
                ticket => ticket.ResolveRequest(payload.ItemId, payload.Accepted, reason, scope.At),
                ticket => payload.Accepted
                    ? $"Aceptó {Name(ticket, payload.ItemId)}"
                    : $"No aceptó {Name(ticket, payload.ItemId)}: {reason}",
                cancellationToken);

    public static async Task<Rejection?> AddPaymentAsync(CommandScope scope, PaymentAddPayload payload, CancellationToken cancellationToken)
    {
        if (payload.PaymentId == Guid.Empty)
        {
            return Rejections.InvalidPayload;
        }

        if (payload.Kind == PaymentKind.Refund && !await scope.AllowsAsync(Permission.Refund, cancellationToken))
        {
            return Rejections.NotAllowed;
        }

        if (await scope.FindOpenDayAsync(cancellationToken) is not { } day)
        {
            return Rejections.DayNotOpen;
        }

        var actor = await scope.GetActorAsync(cancellationToken);
        var payment = new NewPayment(payload.PaymentId, payload.Method, payload.Amount, payload.Tendered, payload.Verified);
        return await scope.ChangeOrderAsync(
            payload.OrderId,
            ticket => ticket.AddPayment(payload.Kind, payment, day.Id, actor),
            _ => $"{(payload.Kind == PaymentKind.Payment ? "Cobró" : "Devolvió")} {Describe(payment)}",
            cancellationToken);
    }

    public static async Task<Rejection?> VerifyPaymentAsync(CommandScope scope, PaymentVerifyPayload payload, CancellationToken cancellationToken)
    {
        var found = await scope.Db.Set<Payment>()
            .Where(payment => payment.Id == payload.PaymentId)
            .Select(payment => new { payment.OrderId, payment.Amount })
            .SingleOrDefaultAsync(cancellationToken);
        return found is null
            ? Rejections.PaymentNotFound
            : await scope.ChangeOrderAsync(
                found.OrderId,
                ticket => ticket.VerifyPayment(payload.PaymentId, payload.Received, scope.At),
                _ => $"{(payload.Received ? "Confirmó" : "No cayó")} la transferencia de {CommandText.Money(found.Amount)}",
                cancellationToken);
    }

    private static bool TryReadPayments(IReadOnlyList<PaymentPayload>? payload, out IReadOnlyList<NewPayment> payments)
    {
        var lines = payload ?? [];
        if (lines.Count > 20 || lines.Any(line => line is null || line.PaymentId == Guid.Empty)
            || lines.DistinctBy(line => line.PaymentId).Count() != lines.Count)
        {
            payments = [];
            return false;
        }

        payments = [.. lines.Select(line => new NewPayment(line.PaymentId, line.Method, line.Amount, line.Tendered, line.Verified))];
        return true;
    }

    private static string Name(OrderTicket ticket, Guid itemId) => CommandText.Name(ticket.Find(itemId)!);

    public static string Plural(int count) => count == 1 ? "1 producto" : $"{count} productos";

    private static string Describe(NewPayment payment) => $"{CommandText.Money(payment.Amount)} {CommandText.Method(payment.Method)}";

    private static string DescribePayments(IReadOnlyList<NewPayment> payments) =>
        payments.Count == 0 ? string.Empty : $". Cobró {string.Join(" y ", payments.Select(Describe))}";
}
