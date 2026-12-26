/** Tope de una sola cantidad, igual que en la API. */
const MAX = 1_000_000;

const toCents = (amount: number): number => Math.round(amount * 100);

/** Suma en centavos enteros: 0.1 + 0.2 debe dar 0.3 exacto. */
export function sumMoney(...amounts: readonly number[]): number {
  return amounts.reduce((cents, amount) => cents + toCents(amount), 0) / 100;
}

export function subtractMoney(from: number, amount: number): number {
  return (toCents(from) - toCents(amount)) / 100;
}

/** Cero o más, sin fracciones de centavo. */
export function isValidAmount(amount: number): boolean {
  return amount >= 0 && amount <= MAX && Math.abs(amount * 100 - toCents(amount)) < 1e-6;
}

export function isPositiveAmount(amount: number): boolean {
  return amount > 0 && isValidAmount(amount);
}

/** Precio de una unidad con sus opciones. Un descuento nunca la deja en negativo. */
export function unitPrice(basePrice: number, optionDeltas: readonly number[]): number {
  return Math.max(0, sumMoney(basePrice, ...optionDeltas));
}
