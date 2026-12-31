import { isPositiveAmount, isValidAmount, subtractMoney, sumMoney } from './money';
import { Checked } from './rejections';
import {
  ItemOption,
  Order,
  OrderItem,
  OrderStatus,
  Payment,
  PaymentKind,
  PaymentMethod,
  RequestState,
} from './state';

/**
 * Las reglas de un pedido, iguales a OrderTicket en la API. Ninguna función cambia el pedido que recibe: regresa uno
 * nuevo, o el código de por qué no se pudo.
 */
const UNDO_WINDOW_MS = 60_000;

export interface Actor {
  readonly staffMemberId: string;
  readonly at: string;
}

export interface NewItem {
  readonly id: string;
  readonly productId: string;
  readonly categoryId: string;
  readonly productName: string;
  readonly photoId: string | null;
  readonly unitPrice: number;
  readonly options: readonly ItemOption[];
}

export interface NewPayment {
  readonly id: string;
  readonly method: PaymentMethod;
  readonly amount: number;
  readonly tendered?: number | null;
  /** Solo importa en una transferencia: ya se vio que cayó. */
  readonly verified?: boolean;
}

/** Un producto cuenta si no está cancelado y no es una solicitud sin aceptar. */
export function isActive(item: OrderItem): boolean {
  return (
    item.cancelledAt === null && (item.requestState === 'none' || item.requestState === 'accepted')
  );
}

/** Lo que se puede quitar se guarda como "Chile" y se lee "Sin chile". */
export function optionLabel(option: Pick<ItemOption, 'name' | 'kind'>): string {
  return option.kind === 'remove' && !option.name.toLowerCase().startsWith('sin ')
    ? `Sin ${option.name.toLowerCase()}`
    : option.name;
}

/** "Grande, Sin chile". Es lo que cocina ve como el antes y el después. */
export function describeOptions(options: readonly ItemOption[]): string {
  return options.map(optionLabel).join(', ') || 'Sin opciones';
}

export function addItems(
  order: Order,
  items: readonly NewItem[],
  payments: readonly NewPayment[],
  openDayId: string,
  actor: Actor,
): Checked<Order> {
  const closed = findClosed(order);
  if (closed !== null) {
    return closed;
  }
  if (items.length === 0) {
    return 'order_empty';
  }
  if (items.some((item) => !isValidAmount(item.unitPrice))) {
    return 'amount_invalid';
  }

  let due = sumMoney(order.balance ?? 0, ...items.map((item) => item.unitPrice));
  for (const payment of payments) {
    const problem = findPaymentProblem(payment, due);
    if (problem !== null) {
      return problem;
    }
    due = subtractMoney(due, payment.amount);
  }

  const addedLater = order.items.length > 0;
  return settle(
    {
      ...order,
      items: [
        ...order.items,
        ...items.map((item) => createItem(item, 'counter', 'none', addedLater, actor.at)),
      ],
      payments: [
        ...(order.payments ?? []),
        ...payments.map((payment) => createPayment('payment', payment, openDayId, actor)),
      ],
    },
    actor.at,
  );
}

/** El pedido que nace al aceptar lo que alguien ordenó desde la app. Se paga al recoger. */
export function startPickup(
  order: Order,
  items: readonly NewItem[],
  promisedAt: string,
  at: string,
): Order {
  return settle(
    {
      ...order,
      source: 'customer',
      promisedAt,
      items: items.map((item) => createItem(item, 'customer', 'none', false, at)),
    },
    at,
  );
}

export function resolveRequest(
  order: Order,
  itemId: string,
  accepted: boolean,
  reason: string | null,
  at: string,
): Checked<Order> {
  const item = findItem(order, itemId);
  if (item === undefined) {
    return 'item_not_found';
  }
  if (item.requestState !== 'pending') {
    return 'request_resolved';
  }
  const closed = findClosed(order);
  if (closed !== null) {
    return closed;
  }
  if (!accepted && reason === null) {
    return 'reason_missing';
  }
  return changeItem(order, itemId, at, {
    requestState: accepted ? 'accepted' : 'rejected',
    rejectReason: accepted ? null : reason,
  });
}

export function deliver(order: Order, at: string): Checked<Order> {
  if (order.status === 'delivered') {
    return order;
  }
  if (order.status === 'cancelled') {
    return 'order_cancelled';
  }
  if (order.status !== 'ready') {
    return 'order_not_ready';
  }
  const balance = order.balance ?? 0;
  if (balance !== 0) {
    return balance > 0 ? 'balance_due' : 'credit_due';
  }
  return settle({ ...order, deliveredAt: at }, at);
}

export function undoDeliver(order: Order, openDayId: string | null, at: string): Checked<Order> {
  if (order.deliveredAt === null) {
    return 'nothing_to_undo';
  }
  if (order.salesDayId !== openDayId) {
    return 'day_closed';
  }
  if (isPastUndo(order.deliveredAt, at)) {
    return 'undo_expired';
  }
  return settle({ ...order, deliveredAt: null }, at);
}

export function cancelOrder(order: Order, reason: string | null, at: string): Checked<Order> {
  if (order.status === 'delivered') {
    return 'order_delivered';
  }
  if (order.status === 'cancelled') {
    return order;
  }
  if (reason === null) {
    return 'reason_missing';
  }
  return settle({ ...order, cancelReason: reason }, at);
}

export function undoCancelOrder(order: Order, at: string): Checked<Order> {
  // Sin motivo, se canceló solo al quitar su último producto: lo que se deshace es ese producto.
  if (order.cancelReason === null || order.cancelledAt === null) {
    return 'nothing_to_undo';
  }
  if (isPastUndo(order.cancelledAt, at)) {
    return 'undo_expired';
  }
  if (wasRefundedSince(order, order.cancelledAt)) {
    return 'already_refunded';
  }
  return settle({ ...order, cancelReason: null }, at);
}

export function setDone(order: Order, itemId: string, done: boolean, at: string): Checked<Order> {
  const item = findItem(order, itemId);
  if (item === undefined) {
    return 'item_not_found';
  }
  const closed = findClosed(order);
  if (closed !== null) {
    return closed;
  }
  if (!isActive(item)) {
    return 'item_not_active';
  }

  // Dos equipos marcaron el mismo producto: gana el toque más reciente, aunque llegue primero.
  if (item.doneChangedAt !== null && Date.parse(at) < Date.parse(item.doneChangedAt)) {
    return order;
  }
  return changeItem(order, itemId, at, {
    doneAt: done ? (item.doneAt ?? at) : null,
    doneChangedAt: at,
  });
}

export function updateItem(
  order: Order,
  itemId: string,
  unitPrice: number,
  options: readonly ItemOption[],
  at: string,
): Checked<Order> {
  const item = findItem(order, itemId);
  if (item === undefined) {
    return 'item_not_found';
  }
  const closed = findClosed(order);
  if (closed !== null) {
    return closed;
  }
  if (item.requestState === 'pending') {
    return 'request_pending';
  }
  if (!isActive(item)) {
    return 'item_not_active';
  }
  if (item.doneAt !== null) {
    return 'item_done';
  }
  if (!isValidAmount(unitPrice)) {
    return 'amount_invalid';
  }
  return changeItem(order, itemId, at, {
    previousSummary: describeOptions(item.options),
    changedAt: at,
    unitPrice,
    options,
  });
}

/** Quita un producto. Si el pedido ya se entregó es una devolución y pide permiso para devolver dinero. */
export function cancelItem(
  order: Order,
  itemId: string,
  reason: string | null,
  canRefund: boolean,
  openDayId: string | null,
  at: string,
): Checked<Order> {
  const item = findItem(order, itemId);
  if (item === undefined) {
    return 'item_not_found';
  }
  if (order.status === 'cancelled') {
    return 'order_cancelled';
  }
  if (item.cancelledAt !== null) {
    return order;
  }
  if (item.requestState === 'pending') {
    return 'request_pending';
  }
  if (item.requestState === 'rejected') {
    return 'item_not_active';
  }
  if (order.status === 'delivered') {
    if (!canRefund) {
      return 'not_allowed';
    }
    // El dinero que se devuelve sale de la caja de hoy.
    if (openDayId === null) {
      return 'day_not_open';
    }
  }
  if (item.doneAt !== null && reason === null) {
    return 'reason_missing';
  }
  return changeItem(order, itemId, at, {
    cancelledAt: at,
    cancelReason: reason,
    cancelSeenAt: null,
  });
}

export function undoCancelItem(order: Order, itemId: string, at: string): Checked<Order> {
  const item = findItem(order, itemId);
  if (item === undefined) {
    return 'item_not_found';
  }
  if (item.cancelledAt === null) {
    return 'nothing_to_undo';
  }
  if (order.cancelReason !== null) {
    return 'order_cancelled';
  }
  // Se quitó antes de entregar: el pedido ya salió sin ese producto.
  if (order.deliveredAt !== null && Date.parse(order.deliveredAt) > Date.parse(item.cancelledAt)) {
    return 'order_delivered';
  }
  if (isPastUndo(item.cancelledAt, at)) {
    return 'undo_expired';
  }
  if (wasRefundedSince(order, item.cancelledAt)) {
    return 'already_refunded';
  }
  return changeItem(order, itemId, at, {
    cancelledAt: null,
    cancelReason: null,
    cancelSeenAt: null,
  });
}

/** "Enterado" de cocina. Vale también para los productos de un pedido cancelado completo. */
export function acknowledgeCancel(order: Order, itemId: string, at: string): Checked<Order> {
  const item = findItem(order, itemId);
  if (item === undefined) {
    return 'item_not_found';
  }
  if (item.cancelledAt === null && order.status !== 'cancelled') {
    return 'item_not_cancelled';
  }
  return changeItem(order, itemId, at, { cancelSeenAt: item.cancelSeenAt ?? at });
}

export function addPayment(
  order: Order,
  kind: PaymentKind,
  payment: NewPayment,
  openDayId: string,
  actor: Actor,
): Checked<Order> {
  // Devolver sí se puede: es lo que sigue de cancelar un pedido pagado.
  if (kind === 'payment' && order.status === 'cancelled') {
    return 'order_cancelled';
  }
  const balance = order.balance ?? 0;
  const problem =
    kind === 'payment'
      ? findPaymentProblem(payment, balance)
      : findRefundProblem(payment.amount, balance);
  if (problem !== null) {
    return problem;
  }
  const payments = [...(order.payments ?? []), createPayment(kind, payment, openDayId, actor)];
  return settle({ ...order, payments }, actor.at);
}

/** Resuelve una transferencia que quedó en "Revisar después". Si no cayó, el pedido vuelve a deber. */
export function verifyPayment(
  order: Order,
  paymentId: string,
  received: boolean,
  at: string,
): Checked<Order> {
  const payments = order.payments ?? [];
  const found = payments.find((payment) => payment.id === paymentId);
  if (found === undefined) {
    return 'payment_not_found';
  }
  if (found.verifiedAt !== null || found.voidedAt !== null) {
    return 'transfer_not_pending';
  }
  const resolved: Payment = { ...found, ...(received ? { verifiedAt: at } : { voidedAt: at }) };
  return settle(
    { ...order, payments: payments.map((payment) => (payment === found ? resolved : payment)) },
    at,
  );
}

export function createItem(
  data: NewItem,
  source: OrderItem['source'],
  requestState: RequestState,
  addedLater: boolean,
  at: string,
): OrderItem {
  return {
    ...data,
    source,
    addedLater,
    requestState,
    rejectReason: null,
    createdAt: at,
    changedAt: null,
    previousSummary: null,
    doneAt: null,
    doneChangedAt: null,
    cancelledAt: null,
    cancelReason: null,
    cancelSeenAt: null,
  };
}

/** Deja al día el estado, las horas y el dinero. La API hace la misma cuenta. */
export function settle(order: Order, at: string): Order {
  const status = findStatus(order);
  const started = order.items.some((item) => isActive(item) && item.doneAt !== null);
  const total =
    status === 'cancelled'
      ? 0
      : sumMoney(...order.items.filter(isActive).map((item) => item.unitPrice));
  const money =
    order.payments === null
      ? { total: null, balance: null }
      : { total, balance: subtractMoney(total, paidAmount(order.payments)) };
  return {
    ...order,
    ...money,
    status,
    firstDoneAt: started ? (order.firstDoneAt ?? at) : null,
    readyAt:
      status === 'ready' ? (order.readyAt ?? at) : status === 'delivered' ? order.readyAt : null,
    cancelledAt: status === 'cancelled' ? (order.cancelledAt ?? at) : null,
  };
}

function findStatus(order: Order): OrderStatus {
  if (order.deliveredAt !== null) {
    return 'delivered';
  }
  if (order.cancelReason !== null) {
    return 'cancelled';
  }
  if (order.items.some((item) => item.requestState === 'pending')) {
    return 'open';
  }
  const active = order.items.filter(isActive);
  if (active.length === 0) {
    return 'cancelled';
  }
  return active.every((item) => item.doneAt !== null) ? 'ready' : 'open';
}

/** Pagos menos devoluciones, sin las transferencias que nunca cayeron. */
function paidAmount(payments: readonly Payment[]): number {
  return sumMoney(
    ...payments
      .filter((payment) => payment.voidedAt === null)
      .map((payment) => (payment.kind === 'payment' ? payment.amount : -payment.amount)),
  );
}

function findItem(order: Order, itemId: string): OrderItem | undefined {
  return order.items.find((item) => item.id === itemId);
}

function changeItem(order: Order, itemId: string, at: string, change: Partial<OrderItem>): Order {
  const items = order.items.map((item) => (item.id === itemId ? { ...item, ...change } : item));
  return settle({ ...order, items }, at);
}

function findClosed(order: Order): 'order_delivered' | 'order_cancelled' | null {
  if (order.status === 'delivered') {
    return 'order_delivered';
  }
  return order.status === 'cancelled' ? 'order_cancelled' : null;
}

function findPaymentProblem(
  payment: NewPayment,
  due: number,
): 'amount_invalid' | 'tendered_short' | 'payment_exceeds_balance' | null {
  if (!isPositiveAmount(payment.amount)) {
    return 'amount_invalid';
  }
  const tendered = payment.tendered ?? null;
  if (payment.method === 'cash' && tendered !== null) {
    if (!isValidAmount(tendered)) {
      return 'amount_invalid';
    }
    if (tendered < payment.amount) {
      return 'tendered_short';
    }
  }
  return payment.amount > due ? 'payment_exceeds_balance' : null;
}

function findRefundProblem(
  amount: number,
  balance: number,
): 'amount_invalid' | 'refund_exceeds_credit' | null {
  if (!isPositiveAmount(amount)) {
    return 'amount_invalid';
  }
  return amount > -balance ? 'refund_exceeds_credit' : null;
}

function createPayment(
  kind: PaymentKind,
  data: NewPayment,
  salesDayId: string,
  actor: Actor,
): Payment {
  // Solo una transferencia de un cliente puede quedar pendiente de revisar.
  const pending = kind === 'payment' && data.method === 'transfer' && data.verified !== true;
  const tendered =
    kind === 'payment' && data.method === 'cash' ? (data.tendered ?? data.amount) : null;
  return {
    id: data.id,
    salesDayId,
    kind,
    method: data.method,
    amount: data.amount,
    tendered,
    changeGiven: tendered === null ? null : subtractMoney(tendered, data.amount),
    verifiedAt: pending ? null : actor.at,
    voidedAt: null,
    staffMemberId: actor.staffMemberId,
    createdAt: actor.at,
  };
}

/** "Deshacer" vale un minuto. Después el cambio ya cuenta. */
export function isPastUndo(since: string, at: string): boolean {
  return Date.parse(at) - Date.parse(since) > UNDO_WINDOW_MS;
}

function wasRefundedSince(order: Order, moment: string): boolean {
  return (order.payments ?? []).some(
    (payment) => payment.kind === 'refund' && Date.parse(payment.createdAt) >= Date.parse(moment),
  );
}
