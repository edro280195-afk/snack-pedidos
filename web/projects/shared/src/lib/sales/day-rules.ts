import { expectedTotals, sameTotals } from './cash-rules';
import { CashCountLine, CommandPayloads } from './commands';
import { localDate } from './day-label';
import { isPositiveAmount, isValidAmount, sumMoney } from './money';
import { Actor } from './order-rules';
import { isLive } from './queue-rules';
import { Checked } from './rejections';
import { CashMovement, ShopState } from './state';

/** El mismo texto que pone la API cuando un corte sin internet no cuadró y nadie escribió por qué. */
const OFFLINE_DIFFERENCE = 'Se cerró sin internet';

/** Abrir caja, mover dinero y hacer corte. */
export function openDay(
  state: ShopState,
  payload: CommandPayloads['day.open'],
  actor: Actor,
): Checked<ShopState> {
  if (!isValidAmount(payload.openingCash)) {
    return 'amount_invalid';
  }
  if (!countMatches(payload.counts, payload.openingCash)) {
    return 'count_mismatch';
  }
  if (state.day !== null) {
    // Otro mostrador abrió primero: lo vendido aquí se une a su día. Si traía caja chica, la API la suma como entrada.
    return payload.offline === true ? state : 'day_already_open';
  }
  // Si abrió sin internet ya está vendiendo: ese día se respeta hasta su corte.
  if (state.business.planStatus === 'suspended' && payload.offline !== true) {
    return 'plan_suspended';
  }

  const labelDate = localDate(actor.at, state.business.timezone);
  const last = state.lastDay;
  return {
    ...state,
    day: {
      id: payload.salesDayId,
      labelDate,
      sequence: last?.labelDate === labelDate ? last.sequence + 1 : 1,
      openedAt: actor.at,
      openedBy: actor.staffMemberId,
      isPractice: state.business.planStatus === 'practice',
      openingCash: payload.openingCash,
      movements: [],
    },
  };
}

export function closeDay(
  state: ShopState,
  payload: CommandPayloads['day.close'],
  reason: string | null,
  seesDifference: boolean,
  actor: Actor,
): Checked<ShopState> {
  const { countedCash, countedCard, countedTransfer, leftForNext } = payload;
  // Tarjeta y transferencia sí pueden quedar en negativo: hoy se devolvió lo que se cobró otro día.
  const amounts = [countedCash, Math.abs(countedCard), Math.abs(countedTransfer), leftForNext];
  if (!amounts.every(isValidAmount)) {
    return 'amount_invalid';
  }
  if (!countMatches(payload.counts, countedCash)) {
    return 'count_mismatch';
  }
  const day = state.day;
  if (day === null) {
    return 'day_not_open';
  }
  if (day.id !== payload.salesDayId) {
    return 'day_closed';
  }
  const blocker = findCloseBlocker(state);
  if (blocker !== null) {
    return blocker;
  }
  if (leftForNext > countedCash) {
    return 'left_more_than_counted';
  }

  const expected = expectedForDay(state);
  const counted = { cash: countedCash, card: countedCard, transfer: countedTransfer };
  const matches = sameTotals(expected, counted);
  if (!matches && reason === null && payload.offline !== true) {
    return 'difference_reason_missing';
  }
  return {
    ...state,
    day: null,
    // El corte no se detiene por lo que falte de contestar: a cada quien se le dice que ya cerraron.
    pickups: [],
    lastDay: {
      id: day.id,
      labelDate: day.labelDate,
      sequence: day.sequence,
      closedAt: Date.parse(actor.at) > Date.parse(day.openedAt) ? actor.at : day.openedAt,
      leftForNext,
      totals: seesDifference
        ? {
            expectedCash: expected.cash,
            countedCash,
            expectedCard: expected.card,
            countedCard,
            expectedTransfer: expected.transfer,
            countedTransfer,
            differenceReason: matches ? null : (reason ?? OFFLINE_DIFFERENCE),
          }
        : null,
    },
    orders: state.orders.filter((order) => isLive(order, null)),
  };
}

export function moveCash(
  state: ShopState,
  payload: CommandPayloads['cash.move'],
  reason: string | null,
  actor: Actor,
): Checked<ShopState> {
  if (!isPositiveAmount(payload.amount)) {
    return 'amount_invalid';
  }
  if (reason === null) {
    return 'reason_missing';
  }
  if (state.day === null) {
    return 'day_not_open';
  }
  if (payload.kind === 'out' && payload.offline !== true && !hasCashFor(state, payload.amount)) {
    return 'not_enough_cash';
  }
  // Lo que salió de la caja es, al centavo, lo que costó la compra. Si el insumo existe lo revisa la API.
  const prices = payload.purchase?.lines.map((line) => line.price);
  if (prices !== undefined && sumMoney(...prices) !== payload.amount) {
    return 'amount_invalid';
  }
  const { movementId, kind, amount } = payload;
  const moved = addMovement(state, { id: movementId, kind, reason, amount }, actor);
  if (payload.needsPurchase !== true) {
    return moved;
  }
  const pending = {
    movementId,
    supplierId: payload.supplierId ?? null,
    reason,
    left: amount,
    isBought: false,
    staffMemberId: actor.staffMemberId,
    createdAt: actor.at,
  };
  return { ...moved, pendingPurchases: [...moved.pendingPurchases, pending] };
}

/**
 * Se anota qué se compró con dinero que ya había salido. La salida no se toca: si sobró o faltó, es otro movimiento del día
 * que esté abierto ahora.
 */
export function settleCash(
  state: ShopState,
  payload: CommandPayloads['cash.settle'],
  reason: string | null,
  actor: Actor,
): Checked<ShopState> {
  const { movementId, purchase, adjustment } = payload;
  const pending = state.pendingPurchases.find((entry) => entry.movementId === movementId);
  if (pending === undefined || (purchase !== undefined && pending.isBought)) {
    return 'purchase_not_pending';
  }
  const spent = sumMoney(...(purchase?.lines ?? []).map((line) => line.price));
  if (purchase !== undefined && !isPositiveAmount(spent)) {
    return 'amount_invalid';
  }
  const settled = {
    ...state,
    pendingPurchases: state.pendingPurchases.filter((entry) => entry !== pending),
  };
  if (adjustment === undefined) {
    return settled;
  }

  // En positivo es lo que sobró; en negativo, lo que faltó.
  const left = sumMoney(pending.left, -spent);
  const { amount } = adjustment;
  if (left === 0 || amount !== Math.abs(left)) {
    return 'amount_invalid';
  }
  if (reason === null) {
    return 'reason_missing';
  }
  if (state.day === null) {
    return 'day_not_open';
  }
  if (left < 0 && payload.offline !== true && !hasCashFor(state, amount)) {
    return 'not_enough_cash';
  }
  const kind = left > 0 ? 'in' : 'out';
  return addMovement(settled, { id: adjustment.movementId, kind, reason, amount }, actor);
}

function addMovement(
  state: ShopState,
  movement: Pick<CashMovement, 'id' | 'kind' | 'reason' | 'amount'>,
  { staffMemberId, at }: Actor,
): ShopState {
  if (state.day === null) {
    return state;
  }
  const added = { ...movement, staffMemberId, createdAt: at };
  return {
    ...state,
    day: { ...state.day, movements: [...(state.day.movements ?? []), added] },
  };
}

/** Cuánto debe haber ahora de cada forma de pago. */
export function expectedForDay(state: ShopState): ReturnType<typeof expectedTotals> {
  const dayId = state.day?.id;
  const payments = state.orders
    .flatMap((order) => order.payments ?? [])
    .filter((payment) => payment.salesDayId === dayId);
  return expectedTotals(state.day?.openingCash ?? 0, payments, state.day?.movements ?? []);
}

/** Si alcanza para sacar esa cantidad. No dice cuánto hay: saberlo antes del corte haría inútil el conteo. */
export function hasCashFor(state: ShopState, amount: number): boolean {
  return amount <= expectedForDay(state).cash;
}

/** Lo primero que impide hacer el corte. */
export function findCloseBlocker(
  state: ShopState,
): 'orders_open' | 'balances_pending' | 'transfers_pending' | null {
  if (state.orders.some((order) => order.status === 'open' || order.status === 'ready')) {
    return 'orders_open';
  }
  if (state.orders.some((order) => order.balance !== 0)) {
    return 'balances_pending';
  }
  const waiting = state.orders
    .flatMap((order) => order.payments ?? [])
    .some((payment) => payment.verifiedAt === null && payment.voidedAt === null);
  return waiting ? 'transfers_pending' : null;
}

/** El último conteo debe sumar lo mismo que el total capturado. */
function countMatches(counts: readonly CashCountLine[] | undefined, total: number): boolean {
  if (counts === undefined || counts.length === 0) {
    return true;
  }
  const last = Math.max(...counts.map((line) => line.attempt ?? 1));
  const amounts = counts
    .filter((line) => (line.attempt ?? 1) === last)
    .map((line) => line.denomination * line.quantity);
  return sumMoney(...amounts) === total;
}
