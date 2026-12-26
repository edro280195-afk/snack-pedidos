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

export type OrderStep = 'refund' | 'charge' | 'charge-deliver' | 'deliver' | 'make' | 'show-qr';

/** Lo que sigue con este pedido. Es el botón principal de su tarjeta. */
export function nextStep(order: Order, marksHere: boolean): OrderStep {
  const balance = order.balance ?? 0;
  if (balance < 0) {
    return 'refund';
  }

  if (order.status === 'ready') {
    return balance > 0 ? 'charge-deliver' : 'deliver';
  }

  if (order.status === 'open' && marksHere) {
    return 'make';
  }

  return balance > 0 ? 'charge' : 'show-qr';
}

export interface OrderProgress {
  readonly done: number;
  readonly total: number;
}

export function progressOf(order: Order): OrderProgress {
  const active = order.items.filter(isActive);
  return { done: active.filter((item) => item.doneAt !== null).length, total: active.length };
}

export function minutesSince(at: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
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
