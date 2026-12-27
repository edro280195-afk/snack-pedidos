import shop from '../../../../../../rules/shop.json';
import { applyCommand } from './apply-command';
import { Command } from './commands';
import { dayLabel, localDate } from './day-label';
import { mergeChanges } from './merge-changes';
import { isValidAmount } from './money';
import { nextFolio } from './queue-rules';
import { Order, ShopChanges, ShopState } from './state';

const initial = shop.state as unknown as ShopState;

function sell(state: ShopState, id: string, minute: number): ShopState {
  const command: Command = {
    commandId: id,
    type: 'order.create',
    staffMemberId: '@cashier',
    occurredAt: `2026-12-20T20:${String(minute).padStart(2, '0')}:00Z`,
    payload: {
      orderId: id,
      salesDayId: state.day?.id ?? '',
      folio: nextFolio(state.day?.id ?? '', state.orders),
      publicToken: 'enlace',
      items: [{ itemId: `${id}-1`, productId: '@water', optionIds: [], unitPrice: 20.5 }],
    },
  };
  const outcome = applyCommand(state, command, 'counter');
  expect(outcome.rejection).toBeNull();
  return outcome.state;
}

const open = applyCommand(
  initial,
  {
    commandId: 'abrir',
    type: 'day.open',
    staffMemberId: '@cashier',
    occurredAt: '2026-12-20T20:00:00Z',
    payload: { salesDayId: '@day', openingCash: 500 },
  },
  'counter',
).state;

const changesFrom = (state: ShopState, orders: readonly Order[]): ShopChanges => ({
  ...state,
  serverTime: '2026-12-20T21:00:00Z',
  revision: 9,
  catalog: null,
  orders,
});

describe('Juntar los cambios que manda la API', () => {
  it('reemplaza lo que cambió, conserva lo demás y respeta el orden de llegada', () => {
    const state = sell(sell(open, 'uno', 1), 'dos', 2);
    const ready: Order = { ...state.orders[0], status: 'ready', revision: 9 };
    const merged = mergeChanges(state, changesFrom(state, [ready]));

    expect(merged.orders.map((order) => [order.id, order.status])).toEqual([
      ['uno', 'ready'],
      ['dos', 'open'],
    ]);
    expect(merged.revision).toBe(9);
    expect(merged.catalog).toBe(state.catalog);
  });

  it('al cerrar el día suelta sus pedidos, menos los que deben dinero', () => {
    const state = sell(sell(open, 'uno', 1), 'dos', 2);
    const settled: Order = { ...state.orders[0], status: 'delivered', balance: 0 };
    const merged = mergeChanges(state, { ...changesFrom(state, [settled]), day: null });

    expect(merged.orders.map((order) => order.id)).toEqual(['dos']);
  });

  it('no deja en cocina pedidos de un día que ya cerró', () => {
    const state = sell(open, 'uno', 1);
    const hidden: Order = { ...state.orders[0], total: null, balance: null, payments: null };
    const kitchen: ShopState = { ...state, orders: [hidden] };

    expect(mergeChanges(kitchen, changesFrom(kitchen, [])).orders).toHaveLength(1);
    expect(mergeChanges(kitchen, { ...changesFrom(kitchen, []), day: null }).orders).toEqual([]);
  });
});

describe('Cocina marca sin conocer el dinero', () => {
  it('el total sigue vacío, no en cero', () => {
    const state = sell(open, 'uno', 1);
    const hidden: Order = { ...state.orders[0], total: null, balance: null, payments: null };
    const outcome = applyCommand(
      { ...state, orders: [hidden] },
      {
        commandId: 'hecho',
        type: 'item.setDone',
        staffMemberId: '@cook',
        occurredAt: '2026-12-20T20:05:00Z',
        payload: { orderId: 'uno', itemId: 'uno-1', done: true },
      },
      'kitchen',
    );

    expect(outcome.state.orders[0]).toMatchObject({
      status: 'ready',
      total: null,
      balance: null,
      payments: null,
      noticeFailed: false,
    });
  });
});

describe('Nombre del día y cantidades', () => {
  it('el día se llama por su fecha, con número si es el segundo', () => {
    expect(dayLabel({ labelDate: '2026-12-26', sequence: 1 })).toBe('26 dic');
    expect(dayLabel({ labelDate: '2027-01-03', sequence: 2 })).toBe('3 ene (2)');
  });

  it('la fecha es la de la tienda, no la de la tableta', () => {
    expect(localDate('2026-12-21T05:59:59Z', 'America/Matamoros')).toBe('2026-12-20');
    expect(localDate('2026-12-21T06:00:00Z', 'America/Matamoros')).toBe('2026-12-21');
    expect(localDate('2026-12-21T06:00:00Z', 'America/Tijuana')).toBe('2026-12-20');
  });

  it('distingue centavos de fracciones de centavo', () => {
    expect([0, 0.1, 19.99, 1_000_000].every(isValidAmount)).toBe(true);
    expect([-1, 0.005, 10.001, 1_000_000.01, NaN, Infinity].some(isValidAmount)).toBe(false);
  });
});
