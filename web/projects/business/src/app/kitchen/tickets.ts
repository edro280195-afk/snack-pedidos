import { compareArrival, isActive, Order, OrderItem } from 'shared';
import { pendingRequests } from '../shop/requests';

export type LineMark = 'added' | 'changed' | 'cancelled';

/** Un producto como lo ve cocina. */
export interface TicketLine {
  readonly item: OrderItem;
  readonly done: boolean;
  /** Qué cambió después de ordenar. Se quita al marcarlo hecho o al tocar "Enterado". */
  readonly mark: LineMark | null;
}

export interface Ticket {
  readonly order: Order;
  readonly lines: readonly TicketLine[];
}

/**
 * Los pedidos que le tocan a cocina, del más antiguo al más nuevo: donde falta algo por hacer o se canceló algo que
 * quizá ya estaban preparando. Con una categoría solo cuentan sus productos.
 */
export function ticketsFor(orders: readonly Order[], categoryId: string | null): readonly Ticket[] {
  return orders
    .map((order): Ticket => ({ order, lines: readLines(order, categoryId) }))
    .filter((ticket) => ticket.lines.some((line) => !line.done))
    .sort((one, other) => compareArrival(one.order, other.order));
}

function readLines(order: Order, categoryId: string | null): readonly TicketLine[] {
  // Lo que ya se entregó salió de la cocina, aunque después lo devuelvan.
  if (order.status === 'delivered') {
    return [];
  }

  return order.items
    .filter((item) => categoryId === null || item.categoryId === categoryId)
    .flatMap((item): readonly TicketLine[] => {
      const done = item.doneAt !== null;
      if (item.cancelledAt !== null || (order.status === 'cancelled' && isActive(item))) {
        return item.cancelSeenAt === null ? [{ item, done, mark: 'cancelled' }] : [];
      }

      return isActive(item) ? [{ item, done, mark: done ? null : markOf(item) }] : [];
    });
}

function markOf(item: OrderItem): LineMark | null {
  if (item.changedAt !== null) {
    return 'changed';
  }

  return item.addedLater ? 'added' : null;
}

export type KitchenSound = 'order' | 'change' | 'request';

/**
 * Qué sonido toca por lo que llegó de otra pantalla, si alguno. Solo suena por lo que esta tableta muestra: quien prepara
 * bebidas no voltea por unos elotes. Lo que marca cocina no suena.
 */
export function soundFor(
  before: readonly Order[],
  after: readonly Order[],
  categoryId: string | null,
): KitchenSound | null {
  const asked = new Set(pendingRequests(before).map((request) => request.item.id));
  if (pendingRequests(after).some((request) => !asked.has(request.item.id))) {
    return 'request';
  }

  const known = new Map(before.map((order) => [order.id, order]));
  const tickets = ticketsFor(after, categoryId);
  if (
    tickets.some((ticket) => ticket.order.status !== 'cancelled' && !known.has(ticket.order.id))
  ) {
    return 'order';
  }

  const changed = tickets.some((ticket) => {
    const items = known.get(ticket.order.id)?.items ?? [];
    const wasCancelled = known.get(ticket.order.id)?.status === 'cancelled';
    return ticket.lines.some((line) => {
      const old = items.find((item) => item.id === line.item.id);
      switch (line.mark) {
        case 'cancelled':
          return old?.cancelledAt === null && !wasCancelled;
        case 'changed':
          return old?.changedAt !== line.item.changedAt;
        case 'added':
          return old === undefined;
        case null:
          return false;
      }
    });
  });
  return changed ? 'change' : null;
}
