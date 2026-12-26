import { Order, Payment } from 'shared';

export interface PendingTransfer {
  readonly order: Order;
  readonly payment: Payment;
}

/** Transferencias que quedaron en "Revisar después". Hay que resolverlas antes del corte. */
export function findPendingTransfers(orders: readonly Order[]): readonly PendingTransfer[] {
  return orders.flatMap((order) =>
    (order.payments ?? [])
      .filter((payment) => payment.verifiedAt === null && payment.voidedAt === null)
      .map((payment) => ({ order, payment })),
  );
}
