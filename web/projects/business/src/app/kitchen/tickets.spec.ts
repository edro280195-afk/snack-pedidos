import { Order, OrderItem } from 'shared';
import { pendingRequests } from '../shop/requests';
import { soundFor, ticketsFor } from './tickets';

const AT = '2026-12-26T20:00:00Z';
const LATER = '2026-12-26T20:05:00Z';

const item = (id: string, changes: Partial<OrderItem> = {}): OrderItem => ({
  id,
  productId: '@corn',
  categoryId: '@snacks',
  productName: 'Elote en vaso',
  photoId: null,
  unitPrice: 55,
  source: 'counter',
  addedLater: false,
  requestState: 'none',
  rejectReason: null,
  createdAt: AT,
  changedAt: null,
  previousSummary: null,
  doneAt: null,
  doneChangedAt: null,
  cancelledAt: null,
  cancelReason: null,
  cancelSeenAt: null,
  options: [],
  ...changes,
});

const order = (
  folio: number,
  items: readonly OrderItem[],
  changes: Partial<Order> = {},
): Order => ({
  id: `pedido-${String(folio)}`,
  salesDayId: 'dia',
  folio,
  folioLetter: null,
  customerName: null,
  status: 'open',
  publicToken: null,
  revision: 1,
  isPractice: false,
  createdBy: '@cashier',
  createdAt: `2026-12-26T20:${String(folio).padStart(2, '0')}:00Z`,
  source: 'counter',
  promisedAt: null,
  phone: null,
  firstDoneAt: null,
  readyAt: null,
  deliveredAt: null,
  cancelledAt: null,
  cancelReason: null,
  items,
  total: null,
  balance: null,
  payments: null,
  noticeFailed: false,
  ...changes,
});

const drink = (id: string, changes: Partial<OrderItem> = {}): OrderItem =>
  item(id, { categoryId: '@drinks', productName: 'Agua fresca', ...changes });

const shown = (orders: readonly Order[], categoryId: string | null = null): readonly string[] =>
  ticketsFor(orders, categoryId).flatMap((ticket) =>
    ticket.lines.map((line) => `${line.item.id}:${line.done ? 'hecho' : (line.mark ?? 'normal')}`),
  );

describe('Lo que ve cocina', () => {
  it('del más antiguo al más nuevo, sin lo que ya está listo', () => {
    const orders = [
      order(3, [item('c')]),
      order(1, [item('a')]),
      order(2, [item('b', { doneAt: AT })], { status: 'ready' }),
    ];
    expect(ticketsFor(orders, null).map((ticket) => ticket.order.folio)).toEqual([1, 3]);
  });

  it('resalta lo agregado y lo que cambió hasta que se hace', () => {
    const added = item('a', { addedLater: true });
    const changed = item('b', { changedAt: LATER, previousSummary: 'Chico' });
    expect(shown([order(1, [added, changed])])).toEqual(['a:added', 'b:changed']);
    expect(shown([order(1, [{ ...added, doneAt: LATER }, changed])])).toEqual([
      'a:hecho',
      'b:changed',
    ]);
  });

  it('lo cancelado se queda hasta que alguien toca "Enterado"', () => {
    const cancelled = item('a', { cancelledAt: LATER });
    const rest = item('b', { doneAt: AT });
    expect(shown([order(1, [cancelled, rest], { status: 'ready' })])).toEqual([
      'a:cancelled',
      'b:hecho',
    ]);
    expect(
      shown([order(1, [{ ...cancelled, cancelSeenAt: LATER }, rest], { status: 'ready' })]),
    ).toEqual([]);
  });

  it('un pedido cancelado completo avisa solo si quedaba algo por hacer', () => {
    const cancelled = { status: 'cancelled', cancelReason: 'Tardó mucho' } as const;
    expect(shown([order(1, [item('a'), item('b', { doneAt: AT })], cancelled)])).toEqual([
      'a:cancelled',
      'b:hecho',
    ]);
    expect(shown([order(1, [item('a', { doneAt: AT })], cancelled)])).toEqual([]);
  });

  it('una solicitud no se prepara hasta que se acepta', () => {
    const asked = item('b', { requestState: 'pending', source: 'customer', addedLater: true });
    const orders = [order(1, [item('a', { doneAt: AT }), asked])];
    expect(shown(orders)).toEqual([]);
    expect(pendingRequests(orders).map((request) => request.item.id)).toEqual(['b']);

    const accepted = { ...asked, requestState: 'accepted' } as const;
    expect(shown([order(1, [item('a', { doneAt: AT }), accepted])])).toEqual([
      'a:hecho',
      'b:added',
    ]);
  });

  it('cada quien ve su parte', () => {
    const orders = [order(1, [item('a'), drink('b')]), order(2, [item('c')])];
    expect(shown(orders, '@drinks')).toEqual(['b:normal']);
    expect(shown([order(1, [item('a'), drink('b', { doneAt: AT })])], '@drinks')).toEqual([]);
  });
});

describe('Qué suena en cocina', () => {
  const before = [order(1, [item('a')])];

  it('distingue pedido nuevo, cambio y solicitud', () => {
    expect(soundFor(before, [...before, order(2, [item('b')])], null)).toBe('order');
    expect(soundFor(before, [order(1, [item('a', { changedAt: LATER })])], null)).toBe('change');
    expect(soundFor(before, [order(1, [item('a'), item('b', { addedLater: true })])], null)).toBe(
      'change',
    );
    expect(soundFor(before, [order(1, [item('a', { cancelledAt: LATER })])], null)).toBe('change');
    expect(
      soundFor(
        before,
        [order(1, [item('a')], { status: 'cancelled', cancelReason: 'Se hizo por error' })],
        null,
      ),
    ).toBe('change');
    expect(
      soundFor(before, [order(1, [item('a'), item('b', { requestState: 'pending' })])], null),
    ).toBe('request');
  });

  it('no suena por lo que hace la misma cocina', () => {
    const asked = [order(1, [item('a'), item('b', { requestState: 'pending', addedLater: true })])];
    const accepted = [
      order(1, [item('a'), item('b', { requestState: 'accepted', addedLater: true })]),
    ];
    expect(soundFor(asked, accepted, null)).toBeNull();
    expect(soundFor(before, [order(1, [item('a', { doneAt: AT })])], null)).toBeNull();
    expect(soundFor([order(1, [item('a', { doneAt: AT })])], before, null)).toBeNull();
  });

  it('con un filtro, solo suena por lo suyo', () => {
    expect(soundFor(before, [...before, order(2, [item('b')])], '@drinks')).toBeNull();
    expect(soundFor(before, [...before, order(2, [drink('b')])], '@drinks')).toBe('order');
  });
});
