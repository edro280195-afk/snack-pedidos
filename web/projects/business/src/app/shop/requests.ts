import { Order, OrderItem } from 'shared';

export interface CustomerRequest {
  readonly order: Order;
  readonly item: OrderItem;
}

/** Lo que los clientes pidieron agregar y nadie ha contestado, en el orden en que lo pidieron. */
export function pendingRequests(orders: readonly Order[]): readonly CustomerRequest[] {
  return orders
    .filter((order) => order.status === 'open')
    .flatMap((order) =>
      order.items
        .filter((item) => item.requestState === 'pending')
        .map((item): CustomerRequest => ({ order, item })),
    )
    .sort((one, other) => Date.parse(one.item.createdAt) - Date.parse(other.item.createdAt));
}
