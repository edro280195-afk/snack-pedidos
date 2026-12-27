import { Order, SalesDay } from './state';

/** En el orden en que llegaron. Con la misma hora decide el número. */
export function compareArrival(one: Order, other: Order): number {
  return Date.parse(one.createdAt) - Date.parse(other.createdAt) || one.folio - other.folio;
}

/** "Van N antes que tú": pedidos abiertos del mismo día creados antes. */
export function countAhead(order: Order, orders: readonly Order[]): number {
  return orders.filter(
    (other) =>
      other.id !== order.id &&
      other.salesDayId === order.salesDayId &&
      other.status === 'open' &&
      compareArrival(other, order) < 0,
  ).length;
}

/** El número como se dice y se muestra: "12", o "B12" si se tomó sin internet habiendo otro mostrador. */
export function orderNumber(order: Pick<Order, 'folio' | 'folioLetter'>): string {
  return `${order.folioLetter ?? ''}${String(order.folio)}`;
}

export function nextFolio(dayId: string, orders: readonly Order[]): number {
  return orders
    .filter((order) => order.salesDayId === dayId)
    .reduce((next, order) => Math.max(next, order.folio + 1), 1);
}

/**
 * Los pedidos que la tableta conserva: los del día, más los de otro día que todavía deben algo o que hoy recibieron o
 * devolvieron dinero. Es la misma regla con la que la API los manda.
 */
export function isLive(order: Order, day: SalesDay | null): boolean {
  return (
    (order.balance !== null && order.balance !== 0) ||
    (day !== null &&
      (order.salesDayId === day.id ||
        (order.payments ?? []).some((payment) => payment.salesDayId === day.id)))
  );
}
