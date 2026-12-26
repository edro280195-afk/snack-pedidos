import { formatMoney } from 'shared';
import { PaymentMethod } from '../../api/types';

export const METHOD_NAMES: Readonly<Record<PaymentMethod, string>> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  transfer: 'Transferencia',
};

export type DifferenceKind = 'exact' | 'over' | 'short';

export interface DifferenceText {
  readonly kind: DifferenceKind;
  readonly text: string;
}

/** Lo contado menos lo esperado, en palabras. */
export function describeDifference(difference: number): DifferenceText {
  if (difference === 0) {
    return { kind: 'exact', text: 'Cuadra exacto' };
  }

  return difference > 0
    ? { kind: 'over', text: `Sobró ${formatMoney(difference)}` }
    : { kind: 'short', text: `Faltó ${formatMoney(-difference)}` };
}
