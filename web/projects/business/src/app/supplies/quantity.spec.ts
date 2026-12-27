import { SupplyMeasure } from 'shared';
import {
  describePurchase,
  describeStock,
  formatEstimate,
  formatQuantity,
  measuresOf,
  pluralOf,
  priceFor,
  pricedBy,
  startingMeasure,
  toBase,
} from './quantity';

const CUPS: SupplyMeasure = {
  unit: 'piece',
  purchaseUnitName: 'paquete',
  purchaseUnitQuantity: 50,
};
const CHEESE: SupplyMeasure = {
  unit: 'gram',
  purchaseUnitName: 'bolsa',
  purchaseUnitQuantity: 5000,
};
const CREAM: SupplyMeasure = {
  unit: 'milliliter',
  purchaseUnitName: null,
  purchaseUnitQuantity: null,
};

describe('Cantidades de insumos', () => {
  it('2 bolsas y media de 5 kilos son 12,500 gramos', () => {
    const [bags, kilos, grams] = measuresOf(CHEESE);

    expect([bags.name, kilos.name, grams.name]).toEqual(['Bolsas', 'Kilos', 'Gramos']);
    expect(toBase(2.5, bags)).toBe(12_500);
    expect(toBase(0.29, kilos)).toBe(290);
    expect(toBase(7, grams)).toBe(7);
  });

  it('las piezas se cuentan sueltas y se compran por paquete', () => {
    expect(startingMeasure(CUPS).name).toBe('Piezas');
    expect(startingMeasure(CUPS, true).name).toBe('Paquetes');
    expect(startingMeasure(CHEESE).name).toBe('Bolsas');
    expect(startingMeasure(CREAM).name).toBe('Litros');
  });

  it.each([
    [2500, 'gram', '2.5 kg'],
    [300, 'gram', '300 g'],
    [0.5, 'gram', '0.5 g'],
    [1, 'piece', '1 pieza'],
    [1200, 'piece', '1,200 piezas'],
    [1000, 'milliliter', '1 L'],
    [750, 'milliliter', '750 ml'],
  ] as const)('%d %s se escribe %s', (quantity, unit, text) => {
    expect(formatQuantity(quantity, unit)).toBe(text);
  });

  it.each([
    [7431.2, 'gram', '7.4 kg'],
    [7.6, 'piece', '8 piezas'],
    [0.2, 'piece', '1 pieza'],
    [0, 'piece', '0 piezas'],
    [-3, 'gram', '0 g'],
  ] as const)('un cálculo de %d %s se redondea a %s', (quantity, unit, text) => {
    expect(formatEstimate(quantity, unit)).toBe(text);
  });

  it('dice también cuántas bolsas son, si llega a media', () => {
    expect(describeStock(CHEESE, 7500)).toBe('7.5 kg (1.5 bolsas)');
    expect(describeStock(CHEESE, 5000)).toBe('5 kg (1 bolsa)');
    expect(describeStock(CHEESE, 900)).toBe('900 g');
    expect(describeStock(CREAM, 900)).toBe('900 ml');
  });

  it('una compra se dice en bolsas solo si son cabales', () => {
    expect(describePurchase(CHEESE, 15_000)).toBe('3 bolsas');
    expect(describePurchase(CHEESE, 2500)).toBe('0.5 bolsas');
    expect(describePurchase(CHEESE, 750)).toBe('750 g');
    expect(describePurchase(CREAM, 2000)).toBe('2 L');
  });

  it('el último precio es de la bolsa, o del kilo, litro o pieza si se compra suelto', () => {
    expect(pricedBy(CHEESE)).toBe('por bolsa');
    expect(pricedBy(CREAM)).toBe('por litro');
    expect(priceFor(CHEESE, 12_500, 420)).toBe(1050);
    expect(priceFor(CREAM, 1500, 60.5)).toBe(90.75);
    expect(priceFor({ ...CREAM, unit: 'piece' }, 12, 2.5)).toBe(30);
  });

  it.each([
    ['bolsa', 'bolsas'],
    ['paquete', 'paquetes'],
    ['costal', 'costales'],
    ['garrafón', 'garrafones'],
    ['six', 'six'],
    ['cruz', 'cruces'],
  ])('de %s, %s', (one, many) => {
    expect(pluralOf(one)).toBe(many);
  });
});
