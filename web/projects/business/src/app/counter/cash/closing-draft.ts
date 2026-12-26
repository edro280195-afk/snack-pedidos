import { ClosedDayTotals, DayTotals, formatMoney, PaymentMethod, subtractMoney } from 'shared';
import { METHODS } from '../method-names';

export interface MethodResult {
  readonly method: PaymentMethod;
  readonly name: string;
  readonly kind: 'exact' | 'over' | 'short';
  readonly text: string;
}

/** "Cuadra exacto", "Sobran $20" o "Faltan $35", por cada forma de pago. */
export function compareTotals(expected: DayTotals, counted: DayTotals): readonly MethodResult[] {
  return METHODS.map(({ method, name }) => {
    const difference = subtractMoney(counted[method], expected[method]);
    if (difference === 0) {
      return { method, name, kind: 'exact', text: 'Cuadra exacto' };
    }

    return difference > 0
      ? { method, name, kind: 'over', text: `Sobran ${formatMoney(difference)}` }
      : { method, name, kind: 'short', text: `Faltan ${formatMoney(-difference)}` };
  });
}

export function compareClosed(totals: ClosedDayTotals): readonly MethodResult[] {
  return compareTotals(
    {
      cash: totals.expectedCash,
      card: totals.expectedCard,
      transfer: totals.expectedTransfer,
    },
    { cash: totals.countedCash, card: totals.countedCard, transfer: totals.countedTransfer },
  );
}
