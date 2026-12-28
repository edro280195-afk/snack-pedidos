import { TvOrder, TvState } from '../api/types';

/** Con más tiempo de listo ya no es novedad: pasa cuando la tele estuvo un rato sin conexión. */
const NEWS_MS = 120_000;

export const isReady = (order: TvOrder): boolean => order.status === 'ready';

/** Los que quedaron listos desde la vez anterior. Recién encendida no anuncia lo que ya estaba. */
export function justReady(before: TvState | null, now: TvState): readonly TvOrder[] {
  if (before === null) {
    return [];
  }

  const known = new Map(before.orders.map(({ id, readyAt }) => [id, readyAt]));
  return now.orders.filter(
    (order) =>
      isReady(order) &&
      order.readyAt !== null &&
      // Un pedido al que le agregaron algo queda listo por segunda vez, con otra hora.
      known.get(order.id) !== order.readyAt &&
      Date.parse(now.serverTime) - Date.parse(order.readyAt) < NEWS_MS,
  );
}

/** Los más nuevos primero: son los que alguien está buscando. */
export function readyOrders({ orders }: TvState): readonly TvOrder[] {
  return orders
    .filter(isReady)
    .sort((one, other) => Date.parse(other.readyAt ?? '') - Date.parse(one.readyAt ?? ''));
}

/** Como van llegando. Es el orden en que los manda la API. */
export function openOrders({ orders }: TvState): readonly TvOrder[] {
  return orders.filter((order) => !isReady(order));
}

export interface Page {
  readonly orders: readonly TvOrder[];
  readonly number: number;
  readonly count: number;
}

/** @param turn Cuántas vueltas han pasado desde la primera página. */
export function pageAt(orders: readonly TvOrder[], size: number, turn: number): Page {
  const count = Math.max(1, Math.ceil(orders.length / size));
  const index = turn % count;
  return { orders: orders.slice(index * size, (index + 1) * size), number: index + 1, count };
}
