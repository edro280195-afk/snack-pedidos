import { Command, formatMoney, Order, orderNumber, ShopState, sumMoney } from 'shared';
import { Refused } from './shop-vault';

/** Cambios rechazados de un mismo pedido, o uno suelto de la caja o del menú. Se deciden juntos. */
export interface ReviewGroup {
  readonly id: string;
  readonly title: string;
  readonly lines: readonly string[];
  readonly reasons: readonly string[];
  /** Descartarlo deja dinero fuera del corte. */
  readonly hasMoney: boolean;
  readonly entries: readonly Refused[];
}

/** De quién es una entrada o una salida: puede no ser quien tiene la tableta. */
const nameOf = (staffMemberId: string, state: ShopState | null): string =>
  state?.people.find((person) => person.id === staffMemberId)?.name ?? 'alguien';

export function groupForReview(
  refused: readonly Refused[],
  state: ShopState | null,
): readonly ReviewGroup[] {
  const groups = new Map<string, Refused[]>();
  for (const entry of refused) {
    const id = orderIdOf(entry.command, state) ?? entry.command.commandId;
    groups.set(id, [...(groups.get(id) ?? []), entry]);
  }

  return Array.from(groups, ([id, entries]) => ({
    id,
    title: titleOf(id, entries, state),
    lines: entries.map(({ command }) => describe(command, state)),
    reasons: Array.from(new Set(entries.map((entry) => entry.reason))),
    hasMoney: entries.some(({ command }) => movesMoney(command)),
    entries,
  }));
}

function orderIdOf({ type, payload }: Command, state: ShopState | null): string | null {
  if (type === 'payment.verify') {
    const paid = (order: Order): boolean =>
      order.payments?.some((payment) => payment.id === payload.paymentId) === true;
    return state?.orders.find(paid)?.id ?? null;
  }

  return 'orderId' in payload ? payload.orderId : null;
}

function titleOf(id: string, entries: readonly Refused[], state: ShopState | null): string {
  const order = state?.orders.find((one) => one.id === id);
  if (order) {
    return `Pedido ${orderNumber(order)} ${order.customerName ?? ''}`.trim();
  }

  for (const { command } of entries) {
    if (command.type === 'order.create') {
      const { folio, folioLetter = null, customerName } = command.payload;
      return `Pedido ${orderNumber({ folio, folioLetter })} ${customerName ?? ''}`.trim();
    }
  }

  const type = entries.at(0)?.command.type;
  return type === 'product.setAvailable'
    ? 'Menú'
    : type === 'attendance.mark'
      ? 'Asistencia'
      : /^(order|item|pickup)\./.test(type ?? '')
        ? 'Pedido'
        : 'Caja';
}

function movesMoney({ type, payload }: Command): boolean {
  return (
    type === 'cash.move' ||
    (type === 'cash.settle' && payload.adjustment !== undefined) ||
    type === 'day.open' ||
    type === 'day.close' ||
    type === 'payment.add' ||
    ((type === 'order.create' || type === 'order.addItems') && (payload.payments ?? []).length > 0)
  );
}

const count = (quantity: number): string =>
  quantity === 1 ? '1 producto' : `${String(quantity)} productos`;

const METHODS = { cash: 'en efectivo', card: 'con tarjeta', transfer: 'por transferencia' };

/** Un cambio en una frase, para quien decide si se vuelve a mandar. */
function describe({ type, payload, staffMemberId }: Command, state: ShopState | null): string {
  switch (type) {
    case 'day.open':
      return `Abrir caja con ${formatMoney(payload.openingCash)}`;
    case 'day.close':
      return `Corte con ${formatMoney(payload.countedCash)} en efectivo`;
    case 'cash.move':
      return `${payload.kind === 'in' ? 'Entró' : 'Salió'} ${formatMoney(payload.amount)}: ${payload.reason}`;
    case 'cash.settle':
      return payload.adjustment
        ? `${payload.adjustment.reason}: ${formatMoney(payload.adjustment.amount)}`
        : 'Anotar qué se compró';
    case 'order.create': {
      const total = sumMoney(...payload.items.map((item) => item.unitPrice));
      const paid = sumMoney(...(payload.payments ?? []).map((payment) => payment.amount));
      return `${count(payload.items.length)} por ${formatMoney(total)}${paid > 0 ? `, pagó ${formatMoney(paid)}` : ''}`;
    }
    case 'order.addItems':
      return `Agregar ${count(payload.items.length)}`;
    case 'order.deliver':
      return 'Entregar';
    case 'order.undoDeliver':
      return 'Deshacer la entrega';
    case 'order.cancel':
      return `Cancelar: ${payload.reason}`;
    case 'order.undoCancel':
      return 'Deshacer la cancelación';
    case 'item.setDone':
      return payload.done ? 'Marcar un producto como hecho' : 'Desmarcar un producto';
    case 'item.update':
      return 'Cambiar un producto';
    case 'item.cancel':
      return 'Quitar un producto';
    case 'item.undoCancel':
      return 'Regresar un producto';
    case 'item.ackCancel':
      return 'Enterado de un producto quitado';
    case 'request.resolve':
      return payload.accepted
        ? 'Aceptar lo que pidió el cliente'
        : 'Rechazar lo que pidió el cliente';
    case 'pickup.accept':
      return 'Aceptar un pedido de la app';
    case 'pickup.reject':
      return `No aceptar un pedido de la app: ${payload.reason}`;
    case 'payment.add':
      return `${payload.kind === 'payment' ? 'Cobrar' : 'Devolver'} ${formatMoney(payload.amount)} ${METHODS[payload.method]}`;
    case 'payment.verify':
      return payload.received ? 'La transferencia sí cayó' : 'La transferencia no cayó';
    case 'product.setAvailable': {
      const product = state?.catalog.products.find((one) => one.id === payload.productId);
      return `${product?.name ?? 'Un producto'}: ${payload.available ? 'ya hay' : 'agotado'}`;
    }
    case 'attendance.mark':
      return `${payload.kind === 'in' ? 'Entrada' : 'Salida'} de ${nameOf(staffMemberId, state)}`;
  }
}
