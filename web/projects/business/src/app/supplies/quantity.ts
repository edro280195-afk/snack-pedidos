import { SupplyMeasure, SupplyUnit } from 'shared';

/** Una forma de medir: "Bolsas" de 5,000 gramos. */
export interface Measure {
  readonly name: string;
  readonly size: number;
}

/** De la más grande a la más chica, que es en la que se guarda. */
const LOOSE: Readonly<Record<SupplyUnit, readonly Measure[]>> = {
  piece: [{ name: 'Piezas', size: 1 }],
  gram: [
    { name: 'Kilos', size: 1000 },
    { name: 'Gramos', size: 1 },
  ],
  milliliter: [
    { name: 'Litros', size: 1000 },
    { name: 'Mililitros', size: 1 },
  ],
};

const SYMBOLS = { gram: ['kg', 'g'], milliliter: ['L', 'ml'] } as const;
const PRICED = { piece: 'por pieza', gram: 'por kilo', milliliter: 'por litro' } as const;

const EXACT = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 });
const ONE_DECIMAL = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });
const WHOLE = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });

export const looseMeasures = (unit: SupplyUnit): readonly Measure[] => LOOSE[unit];

/** En qué se puede contar o comprar. Primero la bolsa o la caja, si así se compra. */
export function measuresOf(supply: SupplyMeasure): readonly Measure[] {
  const { unit, purchaseUnitName: name, purchaseUnitQuantity: size } = supply;
  return name === null || size === null
    ? LOOSE[unit]
    : [{ name: capitalize(pluralOf(name)), size }, ...LOOSE[unit]];
}

/** Las piezas se cuentan de una en una, y lo demás por bolsas o kilos. Al comprar siempre va primero la bolsa o la caja. */
export function startingMeasure(supply: SupplyMeasure, buying = false): Measure {
  const measures = measuresOf(supply);
  return supply.unit === 'piece' && !buying ? measures[measures.length - 1] : measures[0];
}

/** Lo tecleado, en la medida en que se guarda. */
export const toBase = (amount: number, measure: Measure): number =>
  Math.round(amount * measure.size * 1000) / 1000;

/** Una cantidad que alguien escribió: "2.5 kg", "300 g", "1 pieza". */
export const formatQuantity = (quantity: number, unit: SupplyUnit): string =>
  withSymbol(quantity, unit, EXACT, EXACT);

/** Una cantidad que calculó la app. Redondeada, porque es aproximada, y nunca menos de cero. */
export function formatEstimate(quantity: number, unit: SupplyUnit): string {
  const left = quantity > 0 ? Math.max(1, quantity) : 0;
  return withSymbol(left, unit, ONE_DECIMAL, WHOLE);
}

/** "7.4 kg (1.5 bolsas)": como se guarda y como se ve en el estante. */
export function describeStock(supply: SupplyMeasure, quantity: number): string {
  const { purchaseUnitName: name, purchaseUnitQuantity: size } = supply;
  const text = formatEstimate(quantity, supply.unit);
  return name === null || size === null || quantity / size < 0.5
    ? text
    : `${text} (${countPacks(quantity / size, name, ONE_DECIMAL)})`;
}

/** Lo que se compra: "3 bolsas" si son bolsas cabales, o "750 g" si no. */
export function describePurchase(supply: SupplyMeasure, quantity: number): string {
  const { purchaseUnitName: name, purchaseUnitQuantity: size } = supply;
  const isPack = name !== null && size !== null && Number.isInteger((quantity / size) * 4);
  return isPack ? countPacks(quantity / size, name, EXACT) : formatQuantity(quantity, supply.unit);
}

/** De qué es el último precio: "por bolsa", "por kilo". */
export const pricedBy = (supply: SupplyMeasure): string =>
  supply.purchaseUnitName === null ? PRICED[supply.unit] : `por ${supply.purchaseUnitName}`;

/** Cuánto costaría comprar eso al último precio. */
export function priceFor(supply: SupplyMeasure, quantity: number, lastPrice: number): number {
  const priced = supply.purchaseUnitQuantity ?? (supply.unit === 'piece' ? 1 : 1000);
  return Math.round((quantity / priced) * lastPrice * 100) / 100;
}

/** "bolsa" es "bolsas"; "costal", "costales"; "garrafón", "garrafones". */
export function pluralOf(name: string): string {
  if (/[aeiouáéó]$/i.test(name)) {
    return `${name}s`;
  }

  if (/z$/i.test(name)) {
    return `${name.slice(0, -1)}ces`;
  }

  if (/ón$/i.test(name)) {
    return `${name.slice(0, -2)}ones`;
  }

  return /[sx]$/i.test(name) ? name : `${name}es`;
}

function countPacks(packs: number, name: string, format: Intl.NumberFormat): string {
  const text = format.format(packs);
  return `${text} ${text === '1' ? name : pluralOf(name)}`;
}

function withSymbol(
  quantity: number,
  unit: SupplyUnit,
  big: Intl.NumberFormat,
  small: Intl.NumberFormat,
): string {
  if (unit === 'piece') {
    const text = small.format(quantity);
    return `${text} ${text === '1' ? 'pieza' : 'piezas'}`;
  }

  const [large, little] = SYMBOLS[unit];
  return quantity >= 1000
    ? `${big.format(quantity / 1000)} ${large}`
    : `${small.format(quantity)} ${little}`;
}

const capitalize = (text: string): string =>
  text.charAt(0).toLocaleUpperCase('es-MX') + text.slice(1);
