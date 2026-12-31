using SnackPedidos.Domain.Catalog;

namespace SnackPedidos.Domain.Sales;

/// <summary>Renglón de la comanda con sus opciones, en el orden en que se eligieron.</summary>
public sealed class TicketItem(OrderItem item, IEnumerable<OrderItemOption> options)
{
    public OrderItem Item { get; } = item;

    public IReadOnlyList<OrderItemOption> Options { get; internal set; } = [.. options];
}

/// <summary>
/// Un pedido completo: productos, opciones y pagos. Aquí viven las reglas de la sección 5. Cada operación revisa todo
/// antes de cambiar algo, así que un rechazo nunca deja el pedido a medias.
/// </summary>
public sealed class OrderTicket(CustomerOrder order, IEnumerable<TicketItem> items, IEnumerable<Payment> payments)
{
    public const int MaxPendingRequests = 5;
    public static readonly TimeSpan UndoWindow = TimeSpan.FromSeconds(60);

    private readonly List<TicketItem> _items = [.. items];
    private readonly List<Payment> _payments = [.. payments];

    public CustomerOrder Order { get; } = order;

    public IReadOnlyList<TicketItem> Items => _items;

    public IReadOnlyList<Payment> Payments => _payments;

    /// <summary>Suma de los productos que cuentan.</summary>
    public decimal Total => _items.Where(line => Counts(line.Item)).Sum(line => line.Item.UnitPrice);

    /// <summary>Pagos menos devoluciones, sin las transferencias que nunca cayeron.</summary>
    public decimal Paid =>
        _payments.Where(payment => payment.VoidedAt is null)
            .Sum(payment => payment.Kind == PaymentKind.Payment ? payment.Amount : -payment.Amount);

    /// <summary>Positivo: falta cobrar. Negativo: hay que devolver.</summary>
    public decimal Balance => Total - Paid;

    public static OrderTicket Start(NewOrder data, Actor actor) => new(
        new CustomerOrder
        {
            Id = data.Id,
            SalesDayId = data.SalesDayId,
            Folio = data.Folio,
            FolioLetter = data.FolioLetter,
            PublicToken = data.PublicToken,
            CustomerName = data.CustomerName,
            IsPractice = data.IsPractice,
            CreatedBy = actor.StaffMemberId,
            CreatedAt = actor.At,
        },
        [],
        []);

    /// <summary>El pedido que nace al aceptar lo que alguien ordenó desde la app. Se paga al recoger.</summary>
    public static OrderTicket StartPickup(NewOrder data, IReadOnlyList<NewItem> items, DateTimeOffset promisedAt, Actor actor)
    {
        var ticket = Start(data, actor);
        ticket.Order.Source = ItemSource.Customer;
        ticket.Order.PromisedAt = promisedAt;
        foreach (var item in items)
        {
            ticket.Append(item, ItemSource.Customer, RequestState.None, addedLater: false, actor.At);
        }

        ticket.Settle(actor.At);
        return ticket;
    }

    /// <summary>Un producto cuenta si no está cancelado y no es una solicitud sin aceptar.</summary>
    public bool Counts(OrderItem item) => Order.Status != OrderStatus.Cancelled && IsActive(item);

    public TicketItem? Find(Guid itemId) => _items.Find(line => line.Item.Id == itemId);

    /// <summary>Agrega productos y sus pagos. También crea el pedido, cuando todavía no tiene ninguno.</summary>
    public Rejection? AddItems(
        IReadOnlyList<NewItem> items, IReadOnlyList<NewPayment> payments, Guid openDayId, Actor actor)
    {
        if (FindClosed() is { } closed)
        {
            return closed;
        }

        if (items.Count == 0)
        {
            return Rejections.OrderEmpty;
        }

        if (items.Any(item => !MoneyRules.IsValid(item.UnitPrice)))
        {
            return Rejections.AmountInvalid;
        }

        var due = Balance + items.Sum(item => item.UnitPrice);
        foreach (var payment in payments)
        {
            if (FindPaymentProblem(payment, due) is { } problem)
            {
                return problem;
            }

            due -= payment.Amount;
        }

        var addedLater = _items.Count > 0;
        foreach (var item in items)
        {
            Append(item, ItemSource.Counter, RequestState.None, addedLater, actor.At);
        }

        foreach (var payment in payments)
        {
            Append(PaymentKind.Payment, payment, openDayId, actor);
        }

        Settle(actor.At);
        return null;
    }

    /// <summary>Lo que un cliente pide desde su celular. No cuenta hasta que alguien lo acepta.</summary>
    public Rejection? Request(NewItem item, bool requestsAllowed, DateTimeOffset at)
    {
        if (!requestsAllowed)
        {
            return Rejections.RequestsOff;
        }

        if (Order.Status != OrderStatus.Open)
        {
            return Rejections.RequestTooLate;
        }

        if (_items.Count(line => line.Item.RequestState == RequestState.Pending) >= MaxPendingRequests)
        {
            return Rejections.TooManyRequests;
        }

        Append(item, ItemSource.Customer, RequestState.Pending, addedLater: true, at);
        Settle(at);
        return null;
    }

    public Rejection? ResolveRequest(Guid itemId, bool accepted, string? reason, DateTimeOffset at)
    {
        if (Find(itemId) is not { } line)
        {
            return Rejections.ItemNotFound;
        }

        if (line.Item.RequestState != RequestState.Pending)
        {
            return Rejections.RequestResolved;
        }

        if (FindClosed() is { } closed)
        {
            return closed;
        }

        if (!accepted && string.IsNullOrWhiteSpace(reason))
        {
            return Rejections.ReasonMissing;
        }

        line.Item.RequestState = accepted ? RequestState.Accepted : RequestState.Rejected;
        line.Item.RejectReason = accepted ? null : reason;
        Settle(at);
        return null;
    }

    public Rejection? Deliver(DateTimeOffset at)
    {
        if (Order.Status == OrderStatus.Delivered)
        {
            return null;
        }

        if (Order.Status == OrderStatus.Cancelled)
        {
            return Rejections.OrderCancelled;
        }

        if (Order.Status != OrderStatus.Ready)
        {
            return Rejections.OrderNotReady;
        }

        switch (Balance)
        {
            case > 0:
                return Rejections.BalanceDue;
            case < 0:
                return Rejections.CreditDue;
        }

        Order.DeliveredAt = at;
        Settle(at);
        return null;
    }

    public Rejection? UndoDeliver(Guid? openDayId, DateTimeOffset at)
    {
        if (Order.DeliveredAt is not { } delivered)
        {
            return Rejections.NothingToUndo;
        }

        if (Order.SalesDayId != openDayId)
        {
            return Rejections.DayClosed;
        }

        if (at - delivered > UndoWindow)
        {
            return Rejections.UndoExpired;
        }

        Order.DeliveredAt = null;
        Settle(at);
        return null;
    }

    public Rejection? Cancel(string? reason, DateTimeOffset at)
    {
        switch (Order.Status)
        {
            case OrderStatus.Delivered:
                return Rejections.OrderDelivered;
            case OrderStatus.Cancelled:
                return null;
        }

        if (string.IsNullOrWhiteSpace(reason))
        {
            return Rejections.ReasonMissing;
        }

        Order.CancelReason = reason;
        Settle(at);
        return null;
    }

    public Rejection? UndoCancel(DateTimeOffset at)
    {
        // Sin motivo, se canceló solo al quitar su último producto: lo que se deshace es ese producto.
        if (Order.CancelReason is null || Order.CancelledAt is not { } cancelled)
        {
            return Rejections.NothingToUndo;
        }

        if (at - cancelled > UndoWindow)
        {
            return Rejections.UndoExpired;
        }

        if (WasRefundedSince(cancelled))
        {
            return Rejections.AlreadyRefunded;
        }

        Order.CancelReason = null;
        Settle(at);
        return null;
    }

    public Rejection? SetDone(Guid itemId, bool done, DateTimeOffset at)
    {
        if (Find(itemId) is not { } line)
        {
            return Rejections.ItemNotFound;
        }

        if (FindClosed() is { } closed)
        {
            return closed;
        }

        var item = line.Item;
        if (!IsActive(item))
        {
            return Rejections.ItemNotActive;
        }

        // Dos equipos marcaron el mismo producto: gana el toque más reciente, aunque llegue primero.
        if (item.DoneChangedAt is { } last && at < last)
        {
            return null;
        }

        item.DoneAt = done ? item.DoneAt ?? at : null;
        item.DoneChangedAt = at;
        Settle(at);
        return null;
    }

    public Rejection? UpdateItem(Guid itemId, decimal unitPrice, IReadOnlyList<NewOption> options, DateTimeOffset at)
    {
        if (Find(itemId) is not { } line)
        {
            return Rejections.ItemNotFound;
        }

        if (FindClosed() is { } closed)
        {
            return closed;
        }

        var item = line.Item;
        if (item.RequestState == RequestState.Pending)
        {
            return Rejections.RequestPending;
        }

        if (!IsActive(item))
        {
            return Rejections.ItemNotActive;
        }

        if (item.DoneAt is not null)
        {
            return Rejections.ItemDone;
        }

        if (!MoneyRules.IsValid(unitPrice))
        {
            return Rejections.AmountInvalid;
        }

        // Se respeta el precio con el que ordenó: solo cambia lo que cuestan las opciones.
        var basePrice = item.UnitPrice - line.Options.Sum(option => option.PriceDelta);
        var respected = MenuRules.UnitPrice(basePrice, options.Select(option => option.PriceDelta));
        item.MenuPrice = unitPrice != respected ? respected
            : item.MenuPrice is { } menuPrice ? Math.Max(0, menuPrice + unitPrice - item.UnitPrice)
            : null;

        item.PreviousSummary = Describe(line.Options);
        item.ChangedAt = at;
        item.UnitPrice = unitPrice;
        line.Options = Copy(item.Id, options);
        Settle(at);
        return null;
    }

    /// <summary>Quita un producto. Si el pedido ya se entregó es una devolución y pide permiso para devolver dinero.</summary>
    public Rejection? CancelItem(Guid itemId, string? reason, bool canRefund, Guid? openDayId, DateTimeOffset at)
    {
        if (Find(itemId) is not { } line)
        {
            return Rejections.ItemNotFound;
        }

        if (Order.Status == OrderStatus.Cancelled)
        {
            return Rejections.OrderCancelled;
        }

        var item = line.Item;
        if (item.CancelledAt is not null)
        {
            return null;
        }

        switch (item.RequestState)
        {
            case RequestState.Pending:
                return Rejections.RequestPending;
            case RequestState.Rejected:
                return Rejections.ItemNotActive;
        }

        if (Order.Status == OrderStatus.Delivered)
        {
            if (!canRefund)
            {
                return Rejections.NotAllowed;
            }

            // El dinero que se devuelve sale de la caja de hoy.
            if (openDayId is null)
            {
                return Rejections.DayNotOpen;
            }
        }

        if (item.DoneAt is not null && string.IsNullOrWhiteSpace(reason))
        {
            return Rejections.ReasonMissing;
        }

        item.CancelledAt = at;
        item.CancelReason = reason;
        item.CancelSeenAt = null;
        Settle(at);
        return null;
    }

    public Rejection? UndoCancelItem(Guid itemId, DateTimeOffset at)
    {
        if (Find(itemId) is not { } line)
        {
            return Rejections.ItemNotFound;
        }

        var item = line.Item;
        if (item.CancelledAt is not { } cancelled)
        {
            return Rejections.NothingToUndo;
        }

        if (Order.CancelReason is not null)
        {
            return Rejections.OrderCancelled;
        }

        // Se quitó antes de entregar: el pedido ya salió sin ese producto.
        if (Order.DeliveredAt > cancelled)
        {
            return Rejections.OrderDelivered;
        }

        if (at - cancelled > UndoWindow)
        {
            return Rejections.UndoExpired;
        }

        if (WasRefundedSince(cancelled))
        {
            return Rejections.AlreadyRefunded;
        }

        item.CancelledAt = null;
        item.CancelReason = null;
        item.CancelSeenAt = null;
        Settle(at);
        return null;
    }

    /// <summary>"Enterado" de cocina. Vale también para los productos de un pedido cancelado completo.</summary>
    public Rejection? AcknowledgeCancel(Guid itemId, DateTimeOffset at)
    {
        if (Find(itemId) is not { } line)
        {
            return Rejections.ItemNotFound;
        }

        if (line.Item.CancelledAt is null && Order.Status != OrderStatus.Cancelled)
        {
            return Rejections.ItemNotCancelled;
        }

        line.Item.CancelSeenAt ??= at;
        return null;
    }

    public Rejection? AddPayment(PaymentKind kind, NewPayment payment, Guid openDayId, Actor actor)
    {
        // Devolver sí se puede: es lo que sigue de cancelar un pedido pagado.
        if (kind == PaymentKind.Payment && Order.Status == OrderStatus.Cancelled)
        {
            return Rejections.OrderCancelled;
        }

        var problem = kind == PaymentKind.Payment ? FindPaymentProblem(payment, Balance) : FindRefundProblem(payment);
        if (problem is not null)
        {
            return problem;
        }

        Append(kind, payment, openDayId, actor);
        Settle(actor.At);
        return null;
    }

    /// <summary>Resuelve una transferencia que quedó en "Revisar después". Si no cayó, el pedido vuelve a deber.</summary>
    public Rejection? VerifyPayment(Guid paymentId, bool received, DateTimeOffset at)
    {
        if (_payments.Find(payment => payment.Id == paymentId) is not { } found)
        {
            return Rejections.PaymentNotFound;
        }

        if (found.VerifiedAt is not null || found.VoidedAt is not null)
        {
            return Rejections.TransferNotPending;
        }

        if (received)
        {
            found.VerifiedAt = at;
        }
        else
        {
            found.VoidedAt = at;
        }

        Settle(at);
        return null;
    }

    /// <summary>"Grande, Sin chile". Es lo que cocina ve como el antes y el después.</summary>
    public static string Describe(IEnumerable<OrderItemOption> options)
    {
        var text = string.Join(", ", options.Select(option => MenuRules.OptionLabel(option.Name, option.Kind)));
        return text.Length == 0 ? "Sin opciones" : text;
    }

    private static bool IsActive(OrderItem item) =>
        item.CancelledAt is null && item.RequestState is RequestState.None or RequestState.Accepted;

    /// <summary>La única función que decide el estado de un pedido. Ninguna pantalla lo calcula por su cuenta.</summary>
    private OrderStatus FindStatus()
    {
        if (Order.DeliveredAt is not null)
        {
            return OrderStatus.Delivered;
        }

        if (Order.CancelReason is not null)
        {
            return OrderStatus.Cancelled;
        }

        if (_items.Exists(line => line.Item.RequestState == RequestState.Pending))
        {
            return OrderStatus.Open;
        }

        var active = _items.FindAll(line => IsActive(line.Item));
        return active.Count == 0 ? OrderStatus.Cancelled
            : active.TrueForAll(line => line.Item.DoneAt is not null) ? OrderStatus.Ready
            : OrderStatus.Open;
    }

    private void Settle(DateTimeOffset at)
    {
        Order.Status = FindStatus();
        Order.FirstDoneAt = _items.Exists(line => IsActive(line.Item) && line.Item.DoneAt is not null) ? Order.FirstDoneAt ?? at : null;
        Order.ReadyAt = Order.Status switch
        {
            OrderStatus.Ready => Order.ReadyAt ?? at,
            OrderStatus.Delivered => Order.ReadyAt,
            _ => null,
        };
        Order.CancelledAt = Order.Status == OrderStatus.Cancelled ? Order.CancelledAt ?? at : null;
        Order.Balance = Balance;
    }

    private Rejection? FindClosed() => Order.Status switch
    {
        OrderStatus.Delivered => Rejections.OrderDelivered,
        OrderStatus.Cancelled => Rejections.OrderCancelled,
        _ => null,
    };

    private static Rejection? FindPaymentProblem(NewPayment payment, decimal due)
    {
        if (!MoneyRules.IsPositive(payment.Amount))
        {
            return Rejections.AmountInvalid;
        }

        if (payment is { Method: PaymentMethod.Cash, Tendered: { } tendered })
        {
            if (!MoneyRules.IsValid(tendered))
            {
                return Rejections.AmountInvalid;
            }

            if (tendered < payment.Amount)
            {
                return Rejections.TenderedShort;
            }
        }

        return payment.Amount > due ? Rejections.PaymentExceedsBalance : null;
    }

    private Rejection? FindRefundProblem(NewPayment refund) =>
        !MoneyRules.IsPositive(refund.Amount) ? Rejections.AmountInvalid
        : refund.Amount > -Balance ? Rejections.RefundExceedsCredit
        : null;

    private bool WasRefundedSince(DateTimeOffset moment) =>
        _payments.Exists(payment => payment.Kind == PaymentKind.Refund && payment.CreatedAt >= moment);

    private void Append(NewItem data, ItemSource source, RequestState state, bool addedLater, DateTimeOffset at) =>
        _items.Add(new TicketItem(
            new OrderItem
            {
                Id = data.Id,
                OrderId = Order.Id,
                SortOrder = _items.Count,
                ProductId = data.ProductId,
                CategoryId = data.CategoryId,
                ProductName = data.ProductName,
                PhotoId = data.PhotoId,
                UnitPrice = data.UnitPrice,
                MenuPrice = data.MenuPrice,
                Source = source,
                AddedLater = addedLater,
                RequestState = state,
                CreatedAt = at,
            },
            Copy(data.Id, data.Options)));

    private void Append(PaymentKind kind, NewPayment data, Guid openDayId, Actor actor)
    {
        // Solo una transferencia de un cliente puede quedar pendiente de revisar.
        var pending = kind == PaymentKind.Payment && data is { Method: PaymentMethod.Transfer, Verified: false };
        var tendered = kind == PaymentKind.Payment && data.Method == PaymentMethod.Cash ? data.Tendered ?? data.Amount : (decimal?)null;
        _payments.Add(new Payment
        {
            Id = data.Id,
            OrderId = Order.Id,
            SalesDayId = openDayId,
            Kind = kind,
            Method = data.Method,
            Amount = data.Amount,
            Tendered = tendered,
            ChangeGiven = tendered - data.Amount,
            VerifiedAt = pending ? null : actor.At,
            StaffMemberId = actor.StaffMemberId,
            DeviceId = actor.DeviceId,
            SignedIn = actor.SignedIn,
            CreatedAt = actor.At,
        });
    }

    private static OrderItemOption[] Copy(Guid itemId, IReadOnlyList<NewOption> options) =>
    [
        .. options.Select((option, position) => new OrderItemOption
        {
            OrderItemId = itemId,
            OptionItemId = option.OptionItemId,
            SortOrder = position,
            Name = option.Name,
            Kind = option.Kind,
            PriceDelta = option.PriceDelta,
        }),
    ];
}
