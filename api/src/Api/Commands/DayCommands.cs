using Microsoft.EntityFrameworkCore;
using SnackPedidos.Api.Supplies;
using SnackPedidos.Domain.Platform;
using SnackPedidos.Domain.Sales;
using SnackPedidos.Domain.Supplies;

namespace SnackPedidos.Api.Commands;

/// <summary>Abrir caja, mover dinero y hacer corte.</summary>
internal static class DayCommands
{
    private const int MaxAttempts = 2;

    /// <summary>El mismo texto que pone la tableta.</summary>
    private const string OfflineDifference = "Se cerró sin internet";

    public static async Task<Rejection?> OpenAsync(CommandScope scope, DayOpenPayload payload, CancellationToken cancellationToken)
    {
        if (payload.SalesDayId == Guid.Empty)
        {
            return Rejections.InvalidPayload;
        }

        if (!MoneyRules.IsValid(payload.OpeningCash))
        {
            return Rejections.AmountInvalid;
        }

        if (FindCountProblem(payload.Counts, payload.OpeningCash, maxAttempts: 1) is { } problem)
        {
            return problem;
        }

        if (await scope.FindOpenDayAsync(cancellationToken) is { } open)
        {
            return payload.Offline ? await JoinAsync(scope, open, payload, cancellationToken) : Rejections.DayAlreadyOpen;
        }

        // Sin internet no hay cómo confirmarlo: se acepta, porque todas las ventas del día dependen de esto, y queda marcado.
        var actor = await scope.GetActorAsync(cancellationToken);
        if (!actor.SignedIn && !payload.Offline)
        {
            return Rejections.SignInRequired;
        }

        // Si la tableta abrió sin internet ya está vendiendo: ese día se respeta hasta su corte.
        if (scope.PlanStatus == PlanStatus.Suspended && !payload.Offline)
        {
            return Rejections.PlanSuspended;
        }

        var zone = TimeZoneInfo.FindSystemTimeZoneById(scope.Business.Timezone);
        var labelDate = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(scope.At, zone).DateTime);
        var lastSequence = await scope.Db.Set<SalesDay>()
            .Where(day => day.LabelDate == labelDate)
            .MaxAsync(day => (int?)day.Sequence, cancellationToken);
        scope.Db.Add(new SalesDay
        {
            Id = payload.SalesDayId,
            LabelDate = labelDate,
            Sequence = (lastSequence ?? 0) + 1,
            OpenedAt = scope.At,
            OpenedBy = actor.StaffMemberId,
            OpenedDeviceId = actor.DeviceId,
            OpenedSignedIn = actor.SignedIn,
            OpeningCash = payload.OpeningCash,
            IsPractice = scope.Business.IsPracticeAt(scope.At),
        });
        AddCounts(scope, payload.SalesDayId, CashCountKind.Opening, payload.Counts);
        return null;
    }

    /// <summary>
    /// Dos mostradores abrieron caja sin saber uno del otro: vale el primero que llegó. Las ventas del segundo se unen a
    /// ese día y su caja chica entra como dinero que entró, para que el corte cuadre.
    /// </summary>
    private static async Task<Rejection?> JoinAsync(
        CommandScope scope, SalesDay open, DayOpenPayload payload, CancellationToken cancellationToken)
    {
        // Si es la misma tableta, es el mismo cajón: ese dinero ya se contó cuando abrió.
        if (open.OpenedDeviceId == scope.Device.Id || payload.OpeningCash == 0)
        {
            return null;
        }

        var actor = await scope.GetActorAsync(cancellationToken);
        scope.Db.Add(new CashMovement
        {
            Id = payload.SalesDayId,
            SalesDayId = open.Id,
            Kind = CashMovementKind.In,
            Reason = $"Caja chica de {scope.Device.Name}",
            Amount = payload.OpeningCash,
            StaffMemberId = actor.StaffMemberId,
            DeviceId = actor.DeviceId,
            SignedIn = actor.SignedIn,
            CreatedAt = scope.At,
        });
        return null;
    }

    public static async Task<Rejection?> CloseAsync(CommandScope scope, DayClosePayload payload, CancellationToken cancellationToken)
    {
        if (!CommandText.TryClean(payload.DifferenceReason, CommandText.MaxReason, out var differenceReason))
        {
            return Rejections.InvalidPayload;
        }

        // Tarjeta y transferencia sí pueden quedar en negativo: hoy se devolvió lo que se cobró otro día.
        if (!MoneyRules.IsValid(payload.CountedCash) || !MoneyRules.IsValid(Math.Abs(payload.CountedCard))
            || !MoneyRules.IsValid(Math.Abs(payload.CountedTransfer)) || !MoneyRules.IsValid(payload.LeftForNext))
        {
            return Rejections.AmountInvalid;
        }

        if (FindCountProblem(payload.Counts, payload.CountedCash, MaxAttempts) is { } problem)
        {
            return problem;
        }

        if (await scope.FindOpenDayAsync(cancellationToken) is not { } day)
        {
            return Rejections.DayNotOpen;
        }

        if (day.Id != payload.SalesDayId)
        {
            return Rejections.DayClosed;
        }

        var actor = await scope.GetActorAsync(cancellationToken);
        if (!actor.SignedIn && !payload.Offline)
        {
            return Rejections.SignInRequired;
        }

        if (await FindBlockerAsync(scope, cancellationToken) is { } blocker)
        {
            return blocker;
        }

        if (payload.LeftForNext > payload.CountedCash)
        {
            return Rejections.LeftMoreThanCounted;
        }

        var expected = await ReadExpectedAsync(scope, day, cancellationToken);
        var counted = new DayTotals(payload.CountedCash, payload.CountedCard, payload.CountedTransfer);
        if (expected != counted && differenceReason is null)
        {
            // Sin internet la tableta creyó que cuadraba. Ya no hay a quién preguntarle: se guarda el corte tal como se contó.
            if (!payload.Offline)
            {
                return Rejections.DifferenceReasonMissing;
            }

            differenceReason = OfflineDifference;
        }

        day.ClosedAt = scope.At > day.OpenedAt ? scope.At : day.OpenedAt;
        day.ClosedBy = actor.StaffMemberId;
        day.ClosedDeviceId = actor.DeviceId;
        day.ClosedSignedIn = actor.SignedIn;
        day.ExpectedCash = expected.Cash;
        day.CountedCash = counted.Cash;
        day.ExpectedCard = expected.Card;
        day.CountedCard = counted.Card;
        day.ExpectedTransfer = expected.Transfer;
        day.CountedTransfer = counted.Transfer;
        day.DifferenceReason = expected == counted ? null : differenceReason;
        day.LeftForNext = payload.LeftForNext;
        AddCounts(scope, day.Id, CashCountKind.Closing, payload.Counts);
        await PickupCommands.CloseAsync(scope, cancellationToken);
        return null;
    }

    public static async Task<Rejection?> MoveCashAsync(CommandScope scope, CashMovePayload payload, CancellationToken cancellationToken)
    {
        if (payload.MovementId == Guid.Empty || !CommandText.TryClean(payload.Reason, CommandText.MaxReason, out var reason)
            || (payload.Kind != CashMovementKind.Out && (payload.SupplierId is not null || payload.NeedsPurchase))
            || payload is { NeedsPurchase: true, Purchase: not null })
        {
            return Rejections.InvalidPayload;
        }

        if (!MoneyRules.IsPositive(payload.Amount))
        {
            return Rejections.AmountInvalid;
        }

        if (reason is null)
        {
            return Rejections.ReasonMissing;
        }

        if (await scope.FindOpenDayAsync(cancellationToken) is not { } day)
        {
            return Rejections.DayNotOpen;
        }

        // El motivo no dice cuánto hay: saberlo antes del corte haría inútil el conteo.
        if (payload is { Kind: CashMovementKind.Out, Offline: false }
            && payload.Amount > (await ReadExpectedAsync(scope, day, cancellationToken)).Cash)
        {
            return Rejections.NotEnoughCash;
        }

        // Los proveedores no se borran: aunque ya no le compren, el pago fue a él.
        var supplierId = payload.SupplierId ?? payload.Purchase?.SupplierId;
        if (payload.SupplierId is { } paid && !await scope.Db.Set<Supplier>().AnyAsync(supplier => supplier.Id == paid, cancellationToken))
        {
            return Rejections.SupplierNotFound;
        }

        if (payload.Purchase is { } purchase && await AddPurchaseAsync(scope, payload, purchase, cancellationToken) is { } problem)
        {
            return problem;
        }

        var actor = await scope.GetActorAsync(cancellationToken);
        AddMovement(scope, actor, day.Id, payload.MovementId, payload.Kind, reason, payload.Amount, supplierId, payload.NeedsPurchase);
        return null;
    }

    /// <summary>
    /// Se anota qué se compró con dinero que ya había salido. La salida no se toca: si sobró o faltó, es otro movimiento del
    /// día que esté abierto ahora.
    /// </summary>
    public static async Task<Rejection?> SettleCashAsync(CommandScope scope, CashSettlePayload payload, CancellationToken cancellationToken)
    {
        var (movementId, purchase, adjustment, offline) = payload;
        if (movementId == Guid.Empty || adjustment?.MovementId == Guid.Empty || (purchase is not null && purchase.Lines.Any(line => line is null)))
        {
            return Rejections.InvalidPayload;
        }

        if (await PendingCash.FindAsync(scope.Db, movementId, cancellationToken) is not { } pending)
        {
            return Rejections.PurchaseNotPending;
        }

        if (purchase is not null && (pending.IsBought || !MoneyRules.IsPositive(purchase.Total)))
        {
            return pending.IsBought ? Rejections.PurchaseNotPending : Rejections.AmountInvalid;
        }

        var actor = await scope.GetActorAsync(cancellationToken);
        if (adjustment is not null
            && await AddAdjustmentAsync(scope, actor, adjustment, pending.Left - (purchase?.Total ?? 0), offline, cancellationToken) is { } problem)
        {
            return problem;
        }

        if (purchase is not null)
        {
            scope.Restocked = [.. purchase.Lines.Select(line => line.SupplyId)];
            if (await PurchaseBook.AddAsync(scope.Db, purchase, movementId, scope.Person.Id, scope.At, cancellationToken) is { } rejection)
            {
                return rejection;
            }
        }

        scope.Db.Add(new CashSettlement
        {
            CashMovementId = movementId,
            PurchaseId = purchase?.PurchaseId,
            AdjustmentId = adjustment?.MovementId,
            StaffMemberId = actor.StaffMemberId,
            DeviceId = actor.DeviceId,
            SignedIn = actor.SignedIn,
            CreatedAt = scope.At,
        });
        return null;
    }

    /// <param name="left">Lo que sobró. En negativo, lo que faltó.</param>
    private static async Task<Rejection?> AddAdjustmentAsync(
        CommandScope scope, Actor actor, CashAdjustment adjustment, decimal left, bool offline, CancellationToken cancellationToken)
    {
        if (!CommandText.TryClean(adjustment.Reason, CommandText.MaxReason, out var reason))
        {
            return Rejections.InvalidPayload;
        }

        if (left == 0 || adjustment.Amount != Math.Abs(left))
        {
            return Rejections.AmountInvalid;
        }

        if (reason is null)
        {
            return Rejections.ReasonMissing;
        }

        if (await scope.FindOpenDayAsync(cancellationToken) is not { } day)
        {
            return Rejections.DayNotOpen;
        }

        if (left < 0 && !offline && adjustment.Amount > (await ReadExpectedAsync(scope, day, cancellationToken)).Cash)
        {
            return Rejections.NotEnoughCash;
        }

        AddMovement(scope, actor, day.Id, adjustment.MovementId, left > 0 ? CashMovementKind.In : CashMovementKind.Out, reason, adjustment.Amount);
        return null;
    }

    private static void AddMovement(
        CommandScope scope,
        Actor actor,
        Guid salesDayId,
        Guid movementId,
        CashMovementKind kind,
        string reason,
        decimal amount,
        Guid? supplierId = null,
        bool needsPurchase = false) =>
        scope.Db.Add(new CashMovement
        {
            Id = movementId,
            SalesDayId = salesDayId,
            Kind = kind,
            Reason = reason,
            Amount = amount,
            SupplierId = supplierId,
            NeedsPurchase = needsPurchase,
            StaffMemberId = actor.StaffMemberId,
            DeviceId = actor.DeviceId,
            SignedIn = actor.SignedIn,
            CreatedAt = scope.At,
        });

    private static async Task<DayTotals> ReadExpectedAsync(CommandScope scope, SalesDay day, CancellationToken cancellationToken)
    {
        var payments = await scope.Db.Set<Payment>()
            .AsNoTracking().Where(payment => payment.SalesDayId == day.Id).ToListAsync(cancellationToken);
        var movements = await scope.Db.Set<CashMovement>()
            .AsNoTracking().Where(movement => movement.SalesDayId == day.Id).ToListAsync(cancellationToken);
        return CashRules.Expected(day.OpeningCash, payments, movements);
    }

    /// <summary>Lo que salió de la caja es, al centavo, lo que costó la compra.</summary>
    private static async Task<Rejection?> AddPurchaseAsync(
        CommandScope scope, CashMovePayload payload, PurchaseRequest purchase, CancellationToken cancellationToken)
    {
        if (payload.Kind != CashMovementKind.Out || purchase.Lines.Any(line => line is null))
        {
            return Rejections.InvalidPayload;
        }

        if (purchase.Total != payload.Amount)
        {
            return Rejections.AmountInvalid;
        }

        scope.Restocked = [.. purchase.Lines.Select(line => line.SupplyId)];
        return await PurchaseBook.AddAsync(scope.Db, purchase, payload.MovementId, scope.Person.Id, scope.At, cancellationToken);
    }

    /// <summary>
    /// Se revisa todo el negocio, no solo el día: una devolución de otro día que quedó a medias también detiene el corte.
    /// </summary>
    private static async Task<Rejection?> FindBlockerAsync(CommandScope scope, CancellationToken cancellationToken)
    {
        var orders = scope.Db.Set<CustomerOrder>();
        if (await orders.AnyAsync(order => order.Status == OrderStatus.Open || order.Status == OrderStatus.Ready, cancellationToken))
        {
            return Rejections.OrdersOpen;
        }

        if (await orders.AnyAsync(order => order.Balance != 0, cancellationToken))
        {
            return Rejections.BalancesPending;
        }

        return await scope.Db.Set<Payment>().AnyAsync(payment => payment.VerifiedAt == null && payment.VoidedAt == null, cancellationToken)
            ? Rejections.TransfersPending
            : null;
    }

    /// <summary>El último conteo debe sumar lo mismo que el total capturado.</summary>
    private static Rejection? FindCountProblem(IReadOnlyList<CashCountLine>? counts, decimal total, int maxAttempts)
    {
        if (counts is null || counts.Count == 0)
        {
            return null;
        }

        if (counts.Any(line => line is null || line.Attempt < 1 || line.Attempt > maxAttempts || line.Quantity is < 0 or > 100_000
                || !MoneyRules.IsPositive(line.Denomination))
            || counts.DistinctBy(line => (line.Attempt, line.Denomination)).Count() != counts.Count)
        {
            return Rejections.InvalidPayload;
        }

        var last = counts.Max(line => line.Attempt);
        return counts.Where(line => line.Attempt == last).Sum(line => line.Denomination * line.Quantity) == total
            ? null
            : Rejections.CountMismatch;
    }

    private static void AddCounts(CommandScope scope, Guid salesDayId, CashCountKind kind, IReadOnlyList<CashCountLine>? counts) =>
        scope.Db.AddRange((counts ?? []).Select(line => new CashCount
        {
            SalesDayId = salesDayId,
            Kind = kind,
            Attempt = line.Attempt,
            Denomination = line.Denomination,
            Quantity = line.Quantity,
        }));
}
