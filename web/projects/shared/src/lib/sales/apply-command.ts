import { DeviceRole } from '../access/roles';
import { workingSince } from './attendance-rules';
import { Command, COMMAND_RULES, CommandPayloads, ItemPayload, PaymentPayload } from './commands';
import { closeDay, moveCash, openDay, settleCash } from './day-rules';
import {
  acknowledgeCancel,
  Actor,
  addItems,
  addPayment,
  cancelItem,
  cancelOrder,
  deliver,
  NewItem,
  NewPayment,
  resolveRequest,
  setDone,
  startPickup,
  undoCancelItem,
  undoCancelOrder,
  undoDeliver,
  updateItem,
  verifyPayment,
} from './order-rules';
import { compareArrival, nextFolio } from './queue-rules';
import { Checked, isRejected, RejectionCode } from './rejections';
import { Catalog, ItemOption, Order, Person, Pickup, SalesDay, ShopState } from './state';
import { cleanText } from './text';

const MINUTE_MS = 60_000;

export interface CommandOutcome {
  /** El mismo estado de antes si no se pudo. */
  readonly state: ShopState;
  readonly rejection: RejectionCode | null;
}

/**
 * Aplica un cambio en la tableta sin esperar a la API. Decide lo mismo que ella: los casos de la carpeta "rules" corren
 * en los dos lados. Cuando la API responde, su estado reemplaza a este.
 */
export function applyCommand(
  state: ShopState,
  command: Command,
  device: DeviceRole,
): CommandOutcome {
  const result = tryCommand(state, command, device);
  return isRejected(result) ? { state, rejection: result } : { state: result, rejection: null };
}

function tryCommand(state: ShopState, command: Command, device: DeviceRole): Checked<ShopState> {
  const person = state.people.find((candidate) => candidate.id === command.staffMemberId);
  if (person === undefined) {
    return 'person_not_found';
  }
  const rule = COMMAND_RULES[command.type];
  if (!rule.devices.includes(device)) {
    return 'wrong_device';
  }
  if (rule.permission !== null && !person.permissions.includes(rule.permission)) {
    return 'not_allowed';
  }

  const at = command.occurredAt;
  const actor: Actor = { staffMemberId: person.id, at };
  const openDayId = state.day?.id ?? null;

  switch (command.type) {
    case 'day.open':
      return openDay(state, command.payload, actor);
    case 'day.close': {
      const reason = cleanText(command.payload.differenceReason);
      const seesDifference = person.permissions.includes('see_difference');
      return closeDay(state, command.payload, reason, seesDifference, actor);
    }
    case 'cash.move':
      return moveCash(state, command.payload, cleanText(command.payload.reason), actor);
    case 'cash.settle': {
      const reason = cleanText(command.payload.adjustment?.reason);
      return settleCash(state, command.payload, reason, actor);
    }
    case 'order.create':
      return createOrder(state, command.payload, actor);
    case 'order.addItems': {
      if (openDayId === null) {
        return 'day_not_open';
      }
      const items = readItems(state.catalog, command.payload.items);
      if (isRejected(items)) {
        return items;
      }
      const payments = readPayments(command.payload.payments);
      return changeOrder(state, command.payload.orderId, (order) =>
        addItems(order, items, payments, openDayId, actor),
      );
    }
    case 'order.deliver':
      return changeOrder(state, command.payload.orderId, (order) => deliver(order, at));
    case 'order.undoDeliver':
      return changeOrder(state, command.payload.orderId, (order) =>
        undoDeliver(order, openDayId, at),
      );
    case 'order.cancel': {
      const reason = cleanText(command.payload.reason);
      return changeOrder(state, command.payload.orderId, (order) => cancelOrder(order, reason, at));
    }
    case 'order.undoCancel':
      return changeOrder(state, command.payload.orderId, (order) => undoCancelOrder(order, at));
    case 'item.setDone': {
      const { orderId, itemId, done } = command.payload;
      return changeOrder(state, orderId, (order) => setDone(order, itemId, done, at));
    }
    case 'item.update': {
      const { orderId, itemId, optionIds, unitPrice } = command.payload;
      const options = readOptions(state.catalog, optionIds);
      if (isRejected(options)) {
        return options;
      }
      return changeOrder(state, orderId, (order) =>
        updateItem(order, itemId, unitPrice, options, at),
      );
    }
    case 'item.cancel': {
      const { orderId, itemId } = command.payload;
      const reason = cleanText(command.payload.reason);
      const canRefund = person.permissions.includes('refund');
      return changeOrder(state, orderId, (order) =>
        cancelItem(order, itemId, reason, canRefund, openDayId, at),
      );
    }
    case 'item.undoCancel': {
      const { orderId, itemId } = command.payload;
      return changeOrder(state, orderId, (order) => undoCancelItem(order, itemId, at));
    }
    case 'item.ackCancel': {
      const { orderId, itemId } = command.payload;
      return changeOrder(state, orderId, (order) => acknowledgeCancel(order, itemId, at));
    }
    case 'request.resolve': {
      const { orderId, itemId, accepted } = command.payload;
      const reason = cleanText(command.payload.reason);
      return changeOrder(state, orderId, (order) =>
        resolveRequest(order, itemId, accepted, reason, at),
      );
    }
    case 'pickup.accept':
      return acceptPickup(state, command.payload, actor);
    case 'pickup.reject': {
      const reason = cleanText(command.payload.reason);
      return rejectPickup(state, command.payload.orderId, reason, at);
    }
    case 'payment.add': {
      const { orderId, kind } = command.payload;
      if (kind === 'refund' && !person.permissions.includes('refund')) {
        return 'not_allowed';
      }
      if (openDayId === null) {
        return 'day_not_open';
      }
      const payment = readPayment(command.payload);
      return changeOrder(state, orderId, (order) =>
        addPayment(order, kind, payment, openDayId, actor),
      );
    }
    case 'payment.verify': {
      const { paymentId, received } = command.payload;
      const owner = state.orders.find((order) =>
        (order.payments ?? []).some((payment) => payment.id === paymentId),
      );
      return owner === undefined
        ? 'payment_not_found'
        : changeOrder(state, owner.id, (order) => verifyPayment(order, paymentId, received, at));
    }
    case 'product.setAvailable':
      return setAvailable(state, command.payload);
    case 'attendance.mark':
      return markAttendance(state, person, command.payload.kind, at);
  }
}

function createOrder(
  state: ShopState,
  payload: CommandPayloads['order.create'],
  actor: Actor,
): Checked<ShopState> {
  // La venta ya ocurrió: entra al día abierto aunque la tableta la haya tomado en otro.
  const day = state.day;
  if (day === null) {
    return 'day_not_open';
  }
  if (state.orders.some((order) => order.id === payload.orderId)) {
    return 'order_already_exists';
  }
  const items = readItems(state.catalog, payload.items);
  if (isRejected(items)) {
    return items;
  }

  const empty = emptyOrder(
    state,
    day,
    { ...payload, customerName: cleanText(payload.customerName) },
    actor,
  );
  const order = addItems(empty, items, readPayments(payload.payments), day.id, actor);
  return isRejected(order) ? order : addOrder(state, order);
}

/** Sin productos todavía. Si su número ya se usó, toma el siguiente. */
function emptyOrder(
  state: ShopState,
  day: SalesDay,
  data: {
    readonly orderId: string;
    readonly folio: number;
    readonly folioLetter?: string | null;
    readonly publicToken: string;
    readonly customerName: string | null;
  },
  actor: Actor,
): Order {
  const letter = data.folioLetter ?? null;
  const taken = state.orders.some(
    (order) =>
      order.salesDayId === day.id && order.folio === data.folio && order.folioLetter === letter,
  );
  return {
    id: data.orderId,
    salesDayId: day.id,
    folio: taken ? nextFolio(day.id, state.orders) : data.folio,
    folioLetter: letter,
    customerName: data.customerName,
    status: 'open',
    publicToken: data.publicToken,
    revision: 0,
    isPractice: day.isPractice,
    createdBy: actor.staffMemberId,
    createdAt: actor.at,
    source: 'counter',
    promisedAt: null,
    phone: null,
    firstDoneAt: null,
    readyAt: null,
    deliveredAt: null,
    cancelledAt: null,
    cancelReason: null,
    items: [],
    total: 0,
    balance: 0,
    payments: [],
    noticeFailed: false,
  };
}

function addOrder(state: ShopState, order: Order): ShopState {
  return { ...state, orders: [...state.orders, order].sort(compareArrival) };
}

function acceptPickup(
  state: ShopState,
  payload: CommandPayloads['pickup.accept'],
  actor: Actor,
): Checked<ShopState> {
  const pickup = findPickup(state, payload.orderId, actor.at);
  if (isRejected(pickup)) {
    return pickup;
  }
  if (state.day === null) {
    return 'day_not_open';
  }
  const { publicToken, customerName, phone } = pickup;
  const empty = {
    ...emptyOrder(state, state.day, { ...payload, publicToken, customerName }, actor),
    phone,
  };
  const promisedAt = new Date(Date.parse(actor.at) + payload.minutes * MINUTE_MS).toISOString();
  return addOrder(
    withoutPickup(state, pickup),
    startPickup(empty, pickup.items, promisedAt, actor.at),
  );
}

function rejectPickup(
  state: ShopState,
  id: string,
  reason: string | null,
  at: string,
): Checked<ShopState> {
  const pickup = findPickup(state, id, at);
  if (isRejected(pickup)) {
    return pickup;
  }
  return reason === null ? 'reason_missing' : withoutPickup(state, pickup);
}

function findPickup(state: ShopState, id: string, at: string): Checked<Pickup> {
  const pickup = state.pickups.find((candidate) => candidate.id === id);
  if (pickup === undefined) {
    return state.orders.some((order) => order.id === id) ? 'pickup_resolved' : 'pickup_not_found';
  }
  return Date.parse(at) >= Date.parse(pickup.expiresAt) ? 'pickup_expired' : pickup;
}

function withoutPickup(state: ShopState, pickup: Pickup): ShopState {
  return { ...state, pickups: state.pickups.filter((candidate) => candidate !== pickup) };
}

function changeOrder(
  state: ShopState,
  orderId: string,
  change: (order: Order) => Checked<Order>,
): Checked<ShopState> {
  const order = state.orders.find((candidate) => candidate.id === orderId);
  if (order === undefined) {
    return 'order_not_found';
  }
  const changed = change(order);
  if (isRejected(changed)) {
    return changed;
  }
  return {
    ...state,
    orders: state.orders.map((candidate) => (candidate === order ? changed : candidate)),
  };
}

function setAvailable(
  state: ShopState,
  { productId, available }: CommandPayloads['product.setAvailable'],
): Checked<ShopState> {
  const products = state.catalog.products;
  if (!products.some((product) => product.id === productId)) {
    return 'product_not_found';
  }
  return {
    ...state,
    catalog: {
      ...state.catalog,
      products: products.map((product) =>
        product.id === productId ? { ...product, available } : product,
      ),
    },
  };
}

function markAttendance(
  state: ShopState,
  person: Person,
  kind: 'in' | 'out',
  at: string,
): Checked<ShopState> {
  const working = workingSince(person.checkedInAt, Date.parse(at)) !== null;
  if (kind === 'in' && working) {
    return 'already_checked_in';
  }
  if (kind === 'out' && !working) {
    return 'not_checked_in';
  }
  const marked: Person = { ...person, checkedInAt: kind === 'in' ? at : null };
  return {
    ...state,
    people: state.people.map((candidate) => (candidate === person ? marked : candidate)),
  };
}

/** Copia al pedido los nombres del menú: si después cambian, el pedido no. */
function readItems(catalog: Catalog, items: readonly ItemPayload[]): Checked<readonly NewItem[]> {
  if (items.length === 0) {
    return 'order_empty';
  }
  const found: NewItem[] = [];
  let unknownOption = false;
  for (const item of items) {
    const product = catalog.products.find((candidate) => candidate.id === item.productId);
    if (product === undefined) {
      return 'product_not_found';
    }
    const options = readOptions(catalog, item.optionIds);
    if (isRejected(options)) {
      unknownOption = true;
      continue;
    }
    found.push({
      id: item.itemId,
      productId: product.id,
      categoryId: product.categoryId,
      productName: product.name,
      photoId: product.photoId,
      unitPrice: item.unitPrice,
      options,
    });
  }
  return unknownOption ? 'option_not_found' : found;
}

function readOptions(
  catalog: Catalog,
  optionIds: readonly string[],
): Checked<readonly ItemOption[]> {
  const known = catalog.optionGroups.flatMap((group) =>
    group.options.map((option): ItemOption => ({
      optionItemId: option.id,
      name: option.name,
      kind: group.kind,
      priceDelta: option.priceDelta,
    })),
  );
  const found = optionIds.flatMap((id) => known.find((option) => option.optionItemId === id) ?? []);
  return found.length === optionIds.length ? found : 'option_not_found';
}

function readPayments(payments: readonly PaymentPayload[] | undefined): readonly NewPayment[] {
  return (payments ?? []).map(readPayment);
}

function readPayment(payment: PaymentPayload): NewPayment {
  return {
    id: payment.paymentId,
    method: payment.method,
    amount: payment.amount,
    tendered: payment.tendered ?? null,
    verified: payment.verified ?? false,
  };
}

/** Quita espacios de sobra. Vacío es lo mismo que no haber escrito nada. */
