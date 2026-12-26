import { compareTotals } from './closing-draft';
import { countLines, countTotal } from './cash-count';

describe('Contar la caja', () => {
  it('suma billetes y monedas al centavo', () => {
    expect(countTotal({ 500: 1, 20: 3, 0.5: 3 })).toBe(561.5);
  });

  it('manda solo lo que hay', () => {
    expect(countLines({ 100: 2, 50: 0 }, 1)).toEqual([
      { denomination: 100, quantity: 2, attempt: 1 },
    ]);
  });

  it('un cajón vacío también queda como conteo', () => {
    expect(countLines({}, 2)).toEqual([{ denomination: 0.5, quantity: 0, attempt: 2 }]);
  });

  it('dice qué pasó con cada forma de pago', () => {
    const results = compareTotals(
      { cash: 700, card: 50.5, transfer: 0 },
      { cash: 665, card: 70.5, transfer: 0 },
    );

    expect(results.map((result) => result.text)).toEqual([
      'Faltan $35',
      'Sobran $20',
      'Cuadra exacto',
    ]);
  });
});
