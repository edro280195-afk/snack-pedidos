import { compareArrival, isActive, Order, PaymentMethod, subtractMoney, sumMoney } from 'shared';

/** Lo que alguien del mostrador todavía tiene que resolver: entregarlo, cobrarlo o devolver dinero. */
export function needsAttention(order: Order): boolean {
  return order.status === 'open' || order.status === 'ready' || (order.balance ?? 0) !== 0;
}

/** Primero los listos; después, en el orden en que llegaron. */
export function sortOpen(orders: readonly Order[]): readonly Order[] {
  return orders
    .filter(needsAttention)
    .sort(
      (one, other) =>
        Number(other.status === 'ready') - Number(one.status === 'ready') ||
        compareArrival(one, other),
    );
}

export interface OrderGroup {
  readonly name: string;
  readonly orders: readonly Order[];
}

/** Lo que ya se puede entregar, lo que todavía se prepara y lo que solo espera dinero. */
export function groupOpen(orders: readonly Order[], hasKitchen: boolean): readonly OrderGroup[] {
  const sorted = sortOpen(orders);
  return [
    { name: 'Listos para entregar', orders: sorted.filter((order) => order.status === 'ready') },
    {
      name: hasKitchen ? 'En cocina' : 'Por preparar',
      orders: sorted.filter((order) => order.status === 'open'),
    },
    {
      name: 'Falta cobrar o devolver',
      orders: sorted.filter((order) => order.status !== 'ready' && order.status !== 'open'),
    },
  ].filter((group) => group.orders.length > 0);
}

/** Los que ya no tienen nada pendiente. El último en terminar va primero: es el que se busca para corregir algo. */
export function sortFinished(orders: readonly Order[]): readonly Order[] {
  const finishedAt = (order: Order): number =>
    Date.parse(order.deliveredAt ?? order.cancelledAt ?? order.createdAt);
  return orders
    .filter((order) => !needsAttention(order))
    .sort((one, other) => finishedAt(other) - finishedAt(one));
}

export type OrderStep = 'refund' | 'charge' | 'charge-deliver' | 'deliver' | 'make';

/** Lo que sigue con este pedido, si le toca al mostrador. Es el botón principal de su tarjeta. */
export function nextStep(order: Order, marksHere: boolean): OrderStep | null {
  const balance = order.balance ?? 0;
  if (balance < 0) {
    return 'refund';
  }

  if (order.status === 'ready') {
    return balance > 0 ? 'charge-deliver' : 'deliver';
  }

  const { done, total } = progressOf(order);
  if (order.status === 'open' && marksHere && done < total) {
    return 'make';
  }

  return balance > 0 ? 'charge' : null;
}

export interface OrderProgress {
  readonly done: number;
  readonly total: number;
}

export function progressOf(order: Order): OrderProgress {
  const active = order.items.filter(isActive);
  return { done: active.filter((item) => item.doneAt !== null).length, total: active.length };
}

export interface RefundPart {
  readonly method: PaymentMethod;
  readonly amount: number;
}

/** Cómo devolver lo que sobra igual que como se pagó, empezando por el último pago. */
export function refundAsPaid(order: Order): readonly RefundPart[] {
  const counted = (order.payments ?? []).filter((payment) => payment.voidedAt === null);
  const netOf = (method: PaymentMethod): number =>
    sumMoney(
      ...counted
        .filter((payment) => payment.method === method)
        .map((payment) => (payment.kind === 'payment' ? payment.amount : -payment.amount)),
    );
  const methods = new Set(counted.map((payment) => payment.method).reverse());

  let left = Math.max(0, -(order.balance ?? 0));
  const parts: RefundPart[] = [];
  for (const method of methods) {
    const amount = Math.min(left, Math.max(0, netOf(method)));
    if (amount > 0) {
      parts.push({ method, amount });
      left = subtractMoney(left, amount);
    }
  }

  return parts;
}
