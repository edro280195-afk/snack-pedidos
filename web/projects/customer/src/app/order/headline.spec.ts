import { EXAMPLE_ORDER, EXAMPLE_PLACE } from '../testing/customer-host';
import { headlineOf, hintOf, paymentOf, stepsOf } from './headline';
import { PageOrder } from './order-page.types';

const NOW = Date.parse('2026-12-27T02:00:00Z');

const order = (changes: Partial<PageOrder> = {}): PageOrder => ({
  ...EXAMPLE_ORDER,
  ...changes,
});

describe('Estado del pedido', () => {
  const cases: readonly (readonly [string, Partial<PageOrder>])[] = [
    ['4 van antes que tú', { ahead: 4 }],
    ['1 va antes que tú', { ahead: 1 }],
    ['¡Sigues tú!', { ahead: 0 }],
    ['¡Antojo listo!', { status: 'ready' }],
    ['Entregado. ¡Provecho!', { status: 'delivered' }],
    ['Pedido cancelado', { status: 'cancelled' }],
  ];
  it.each(cases)('dice "%s"', (text, changes) => {
    expect(headlineOf(order(changes), NOW)).toBe(text);
  });

  it('a quien ordenó desde la app le dice la hora, no cuántos van antes', () => {
    const promised = order({ ahead: 3, promisedAt: '2026-12-27T02:20:00Z' });
    expect(headlineOf(promised, NOW)).toMatch(/^Listo como a las \d{1,2}:20 [ap]\.\s?m\.$/);
    expect(headlineOf(promised, NOW + 21 * 60_000)).toBe('Ya casi está');
    expect(hintOf(promised, EXAMPLE_PLACE)).toContain('Ya lo aceptaron');
  });

  const progress: readonly (readonly [string, Partial<PageOrder>, string])[] = [
    ['recién hecho', {}, 'current pending pending'],
    ['ya empezado', { started: true }, 'done current pending'],
    ['listo', { status: 'ready', started: true }, 'done done current'],
    ['entregado', { status: 'delivered', started: true }, 'done done done'],
  ];
  it.each(progress)('avance de uno %s', (_, changes, expected) => {
    const steps = stepsOf(order(changes));
    expect(steps.map((step) => step.state).join(' ')).toBe(expected);
  });

  const payments: readonly (readonly [string, number])[] = [
    ['Pagas $55 al recoger', 55],
    ['Ya está pagado', 0],
    ['Te devuelven $20', -20],
  ];
  it.each(payments)('del dinero dice "%s"', (text, balance) => {
    expect(paymentOf(order({ balance }))).toBe(text);
  });

  it('ya listo, dice dónde se recoge y si falta pagar', () => {
    expect(hintOf(order({ status: 'ready', balance: 0 }), null)).toBe('Recógelo en el mostrador.');
    expect(hintOf(order({ status: 'ready', balance: 55 }), null)).toBe(
      'Recógelo en el mostrador. Pagas $55.',
    );
    expect(hintOf(order({ status: 'ready', balance: 55 }), EXAMPLE_PLACE)).toBe(
      'Pasa por él a Hidalgo 120, Centro. Pagas $55.',
    );
  });
});
