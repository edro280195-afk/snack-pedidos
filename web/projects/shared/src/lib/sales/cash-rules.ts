import { sumMoney } from './money';
import { CashMovement, Payment } from './state';

export interface DayTotals {
  readonly cash: number;
  readonly card: number;
  readonly transfer: number;
}

export type CountedPayment = Pick<Payment, 'kind' | 'method' | 'amount' | 'voidedAt'>;

/** La fórmula del corte, igual que en la API. Las transferencias que nunca cayeron no cuentan. */
export function expectedTotals(
  openingCash: number,
  payments: readonly CountedPayment[],
  movements: readonly Pick<CashMovement, 'kind' | 'amount'>[],
): DayTotals {
  const received = (method: Payment['method']): number[] =>
    payments
      .filter((payment) => payment.method === method && payment.voidedAt === null)
      .map((payment) => (payment.kind === 'payment' ? payment.amount : -payment.amount));
  const moved = movements.map((movement) =>
    movement.kind === 'in' ? movement.amount : -movement.amount,
  );
  return {
    cash: sumMoney(openingCash, ...received('cash'), ...moved),
    card: sumMoney(...received('card')),
    transfer: sumMoney(...received('transfer')),
  };
}

export function sameTotals(one: DayTotals, other: DayTotals): boolean {
  return one.cash === other.cash && one.card === other.card && one.transfer === other.transfer;
}
