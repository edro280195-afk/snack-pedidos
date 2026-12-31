import { Order, OrderItem, Payment, PaymentMethod } from 'shared';
import { minutesSince } from '../../shop/minutes';
import {
  groupOpen,
  needsAttention,
  nextStep,
  refundAsPaid,
  sortFinished,
  sortOpen,
} from './open-orders';

const order = (changes: Partial<Order>): Order => ({
  id: 'pedido',
  salesDayId: 'dia',
  folio: 1,
  folioLetter: null,
  customerName: null,
  status: 'open',
  publicToken: null,
  revision: 1,
  isPractice: false,
  createdBy: '@cashier',
  createdAt: '2026-12-26T20:00:00Z',
  source: 'counter',
  promisedAt: null,
  phone: null,
  firstDoneAt: null,
  readyAt: null,
  deliveredAt: null,
  cancelledAt: null,
  cancelReason: null,
  items: [] as readonly OrderItem[],
  total: 100,
  balance: 0,
  payments: [],
  noticeFailed: false,
  ...changes,
});

const paid = (method: PaymentMethod, amount: number, changes: Partial<Payment> = {}): Payment => ({
  id: `${method}-${String(amount)}`,
  salesDayId: 'dia',
  kind: 'payment',
  method,
  amount,
  tendered: null,
  changeGiven: null,
  verifiedAt: '2026-12-26T20:00:00Z',
  voidedAt: null,
  staffMemberId: '@cashier',
  createdAt: '2026-12-26T20:00:00Z',
  ...changes,
});

describe('Abiertos', () => {
  it('muestra lo que falta entregar, cobrar o devolver', () => {
    expect(needsAttention(order({ status: 'delivered' }))).toBe(false);
    expect(needsAttention(order({ status: 'cancelled', balance: -80 }))).toBe(true);
    expect(needsAttention(order({ status: 'delivered', balance: 20 }))).toBe(true);
  });

  it('primero los listos y luego del más antiguo al más nuevo', () => {
    const orders = [
      order({ folio: 3, createdAt: '2026-12-26T20:20:00Z' }),
      order({ folio: 1, createdAt: '2026-12-26T20:00:00Z' }),
      order({ folio: 2, createdAt: '2026-12-26T20:10:00Z', status: 'ready' }),
    ];
    expect(sortOpen(orders).map((one) => one.folio)).toEqual([2, 1, 3]);
  });

  it('separa lo que se entrega, lo que se prepara y lo que solo espera dinero', () => {
    const orders = [
      order({ folio: 1 }),
      order({ folio: 2, status: 'ready' }),
      order({ folio: 3, status: 'cancelled', balance: -20 }),
      order({ folio: 4, status: 'delivered' }),
    ];
    const names = (hasKitchen: boolean): readonly string[] =>
      groupOpen(orders, hasKitchen).map(
        (group) => `${group.name}: ${group.orders.map((one) => one.folio).join()}`,
      );
    expect(names(true)).toEqual([
      'Listos para entregar: 2',
      'En cocina: 1',
      'Falta cobrar o devolver: 3',
    ]);
    expect(names(false)[1]).toBe('Por preparar: 1');
    expect(groupOpen([orders[3]], true)).toEqual([]);
  });

  it('los terminados, del último al primero', () => {
    const orders = [
      order({ folio: 1, status: 'delivered', deliveredAt: '2026-12-26T20:30:00Z' }),
      order({ folio: 2, status: 'cancelled', cancelledAt: '2026-12-26T20:40:00Z' }),
      order({ folio: 3 }),
      order({ folio: 4, status: 'delivered', deliveredAt: '2026-12-26T20:35:00Z' }),
    ];
    expect(sortFinished(orders).map((one) => one.folio)).toEqual([2, 4, 1]);
  });

  const waiting = { cancelledAt: null, requestState: 'none', doneAt: null } as OrderItem;
  const done = { ...waiting, doneAt: '2026-12-26T20:05:00Z' } as OrderItem;
  const steps: readonly (readonly [string, Partial<Order>, boolean, string | null])[] = [
    ['listo y pagado', { status: 'ready' }, false, 'deliver'],
    ['listo y debe', { status: 'ready', balance: 55 }, false, 'charge-deliver'],
    ['en cocina y debe', { balance: 55 }, false, 'charge'],
    ['en cocina y pagado', {}, false, null],
    ['sin pantalla de cocina', { balance: 55, items: [waiting] }, true, 'make'],
    ['sin cocina, hecho y con algo por contestar', { items: [done] }, true, null],
    ['pagó de más', { status: 'ready', balance: -20 }, false, 'refund'],
    ['cancelado y pagado', { status: 'cancelled', balance: -20 }, true, 'refund'],
  ];

  it.each(steps)('%s', (_, changes, marksHere, expected) => {
    expect(nextStep(order(changes), marksHere)).toBe(expected);
  });

  it('cuenta minutos completos y nunca negativos', () => {
    const now = Date.parse('2026-12-26T20:12:59Z');
    expect(minutesSince('2026-12-26T20:00:00Z', now)).toBe(12);
    expect(minutesSince('2026-12-26T20:13:30Z', now)).toBe(0);
  });

  describe('Devolver como pagó', () => {
    it('empieza por el último pago', () => {
      const split = order({
        balance: -60,
        payments: [paid('cash', 100), paid('card', 50)],
      });
      expect(refundAsPaid(split)).toEqual([
        { method: 'card', amount: 50 },
        { method: 'cash', amount: 10 },
      ]);
    });

    it('no cuenta lo que ya se devolvió ni lo que nunca cayó', () => {
      const partial = order({
        balance: -70,
        payments: [
          paid('card', 100),
          paid('card', 30, { kind: 'refund' }),
          paid('transfer', 40, { voidedAt: '2026-12-26T20:05:00Z' }),
        ],
      });
      expect(refundAsPaid(partial)).toEqual([{ method: 'card', amount: 70 }]);
    });
  });
});
