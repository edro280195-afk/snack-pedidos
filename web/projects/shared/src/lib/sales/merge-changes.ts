import { compareArrival, isLive } from './queue-rules';
import { ShopChanges, ShopState } from './state';

/** Junta lo que ya tenía la pantalla con lo que cambió. Lo que manda la API siempre gana. */
export function mergeChanges(state: ShopState, changes: ShopChanges): ShopState {
  const received = new Set(changes.orders.map((order) => order.id));
  const kept = state.orders.filter((order) => !received.has(order.id));
  return {
    revision: changes.revision,
    business: changes.business,
    people: changes.people,
    catalog: changes.catalog ?? state.catalog,
    day: changes.day,
    lastDay: changes.lastDay,
    orders: [...kept, ...changes.orders]
      .filter((order) => isLive(order, changes.day))
      .sort(compareArrival),
    stockAlerts: changes.stockAlerts,
    suppliers: changes.suppliers,
    pendingPurchases: changes.pendingPurchases,
    pickups: changes.pickups,
  };
}
