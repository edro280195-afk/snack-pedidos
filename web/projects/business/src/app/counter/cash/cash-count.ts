import { CashCountLine, sumMoney } from 'shared';

/** Billetes y monedas de México. El de $20 junta billete y moneda. */
export const DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5] as const;

/** Cuántas piezas hay de cada denominación. */
export type CashCount = Readonly<Partial<Record<number, number>>>;

export function countTotal(count: CashCount): number {
  return sumMoney(...DENOMINATIONS.map((value) => value * (count[value] ?? 0)));
}

/** Las mismas piezas de cada una, no solo el mismo total. */
export const sameCount = (one: CashCount, other: CashCount): boolean =>
  DENOMINATIONS.every((value) => (one[value] ?? 0) === (other[value] ?? 0));

/** Solo lo que sí hay. Un cajón vacío también es un conteo, y se guarda con un cero. */
export function countLines(count: CashCount, attempt: number): readonly CashCountLine[] {
  const lines = DENOMINATIONS.map((denomination) => ({
    denomination,
    quantity: count[denomination] ?? 0,
    attempt,
  }));
  const found = lines.filter((line) => line.quantity > 0);
  return found.length > 0 ? found : lines.slice(-1);
}
