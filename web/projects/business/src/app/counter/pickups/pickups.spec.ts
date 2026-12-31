import { TestBed } from '@angular/core/testing';
import { Order, Pickup, SalesDay } from 'shared';
import { vi } from 'vitest';
import { FakeAudio } from '../../testing/fake-audio';
import { EXAMPLE_SHOP } from '../../testing/fake-shop';
import { ShopHost } from '../../testing/shop-host';
import { Notices } from '../../ui/notices';
import { isLate, timeLeft, waitingPickups } from './pickups';

const MINUTE = 60_000;
const inMinutes = (minutes: number): string =>
  new Date(Date.now() + minutes * MINUTE).toISOString();

const pickup = (changes: Partial<Pickup> = {}): Pickup => ({
  id: 'de-luis',
  customerName: 'Luis',
  phone: '8991234567',
  collected: 0,
  total: 95,
  createdAt: inMinutes(-1),
  expiresAt: inMinutes(4),
  publicToken: 'enlace-de-luis',
  items: ['Elote en vaso', 'Papas preparadas'].map((name, index) => {
    const product = EXAMPLE_SHOP.catalog.products.find((one) => one.name === name);
    return {
      id: `renglon-${String(index)}`,
      productId: product?.id ?? '',
      categoryId: product?.categoryId ?? '',
      productName: name,
      photoId: null,
      unitPrice: product?.basePrice ?? 0,
      options: [],
    };
  }),
  ...changes,
});

const DAY: SalesDay = {
  id: 'dia-abierto',
  labelDate: '2026-12-26',
  sequence: 1,
  openedAt: inMinutes(-60),
  openedBy: '@owner',
  openingCash: 500,
  isPractice: false,
  movements: [],
};

const open = (pickups: readonly Pickup[] = [pickup()], path = '/mostrador'): Promise<ShopHost> =>
  ShopHost.open({ path, state: { day: DAY, pickups, orders: [] } });

describe('Pedidos por la app en Mostrador', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('avisa en cualquier pantalla y suena', async () => {
    FakeAudio.install({ blocked: false });
    const host = await open(undefined, '/mostrador/caja');
    expect(host.text).toContain('Luis pidió por la app');
    expect(host.text).toContain('2 productos, $95');
    expect(FakeAudio.notes).toBeGreaterThan(0);
  });

  it('sin nada que contestar no se ve ni suena', async () => {
    FakeAudio.install({ blocked: false });
    const host = await open([pickup({ expiresAt: inMinutes(-1) })]);
    expect(host.text).not.toContain('pidió por la app');
    expect(FakeAudio.notes).toBe(0);
  });

  it('se acepta en dos toques y nace el pedido con la hora prometida', async () => {
    const host = await open();
    await host.tap('Contestar');
    expect(host.text).toContain('Pedido de Luis');
    expect(host.text).toContain('Paga al recoger');
    expect(host.text).toContain('899 123 4567');
    expect(host.text).toContain('Es la primera vez que te pide');
    expect(document.querySelector('app-customer-phone a')?.getAttribute('href')).toBe(
      'tel:8991234567',
    );
    await host.tap('Aceptar, listo a las');

    expect(host.shop.received.at(-1)?.payload).toEqual({
      orderId: 'de-luis',
      folio: 1,
      minutes: 15,
    });
    expect(TestBed.inject(Notices).notice()?.message).toBe('Pedido 1 de Luis aceptado');
    expect(host.text).not.toContain('pidió por la app');
    await host.tap('Abiertos');
    expect(host.text).toMatch(/App, para las \d{1,2}:\d{2}/);
    await host.tap('Ver pedido');
    expect(host.text).toContain('Lo pidió en la app para las');
    expect(host.text).toContain('Falta cobrar $95');
    expect(host.text).toContain('899 123 4567');
  });

  it('a quien ya ha venido no hace falta llamarle', async () => {
    const host = await open([pickup({ collected: 3 })]);
    await host.tap('Contestar');
    expect(host.text).toContain('Ya te ha recogido 3 pedidos');
    expect(host.text).not.toContain('primera vez');
  });

  it('si al llamar resulta broma, se rechaza y ya no se le recibe', async () => {
    const host = await open();
    await host.tap('Contestar', 'No se puede', 'No contestaste el teléfono');
    document.querySelector<HTMLInputElement>('app-pickup-sheet input[type=checkbox]')?.click();
    await host.settle();
    await host.tap('Avisar que no se puede');
    expect(host.shop.received.at(-1)?.payload).toEqual({
      orderId: 'de-luis',
      reason: 'No contestaste el teléfono',
      blockCustomer: true,
    });
  });

  it('recuerda los minutos de la última vez, también si se escribieron', async () => {
    const host = await open([pickup(), pickup({ id: 'de-ana', customerName: 'Ana' })]);
    expect(host.text).toContain('2 pedidos por la app');
    expect(host.text).toContain('Luis y Ana');
    await host.tap('Contestar', 'Otro');
    await host.type('3');
    expect(host.text).toContain('De 5 a 120 minutos');
    expect(host.isDisabled('Aceptar')).toBe(true);
    await host.type('5');
    await host.tap('Aceptar, listo a las');
    expect(host.shop.received.at(-1)?.payload).toMatchObject({ minutes: 35 });

    expect(host.text).toContain('Ana pidió por la app');
    await host.tap('Contestar', 'Aceptar, listo a las');
    expect(host.shop.received.at(-1)?.payload).toMatchObject({ orderId: 'de-ana', minutes: 35 });
  });

  it('para no aceptar hay que decir por qué', async () => {
    const host = await open();
    await host.tap('Contestar', 'No se puede');
    expect(host.isDisabled('Avisar que no se puede')).toBe(true);
    await host.tap('Hay mucha gente', 'Avisar que no se puede');
    expect(host.shop.received.at(-1)).toMatchObject({
      type: 'pickup.reject',
      payload: { orderId: 'de-luis', reason: 'Hay mucha gente' },
    });
    expect(host.shop.state.pickups).toEqual([]);
    expect(host.shop.state.orders).toEqual([]);
  });

  it('si alguien lo cancela con la hoja abierta, lo dice y ya no se contesta', async () => {
    const host = await open([pickup({ expiresAt: new Date(Date.now() + 1_500).toISOString() })]);
    await host.tap('Contestar');
    await host.waitFor(() => host.text.includes('Ya no espera respuesta'));
    expect(host.isDisabled('No se puede')).toBe(true);
    expect(host.isDisabled('Aceptar, listo a las')).toBe(true);
  });

  it('al cancelarlo se puede dejar de recibir pedidos de ese celular', async () => {
    const host = await open();
    await host.tap('Contestar', 'Aceptar, listo a las', 'Abiertos', 'Ver pedido');
    await host.tap('Cancelar pedido', 'No pasó por él');
    document.querySelector<HTMLInputElement>('app-cancel-sheet input[type=checkbox]')?.click();
    await host.settle();
    await host.tap('Cancelar pedido');
    expect(host.shop.received.at(-1)).toMatchObject({
      type: 'order.cancel',
      payload: { orderId: 'de-luis', reason: 'No pasó por él', blockCustomer: true },
    });
  });

  it('antes del corte recuerda lo que falta contestar', async () => {
    const host = await open(undefined, '/mostrador/corte');
    expect(host.text).toContain('Un pedido de la app espera respuesta');
  });

  it('cuenta lo que falta y pone primero al que se le acaba el tiempo', () => {
    const now = Date.parse('2026-12-31T02:00:00Z');
    const until = (time: string, id: string): Pickup =>
      pickup({ id, expiresAt: `2026-12-31T${time}Z` });
    const waiting = waitingPickups(
      [until('02:04:32', 'dos'), until('02:00:05', 'uno'), until('02:00:00', 'vencido')],
      now,
    );
    expect(waiting.map(({ id }) => id)).toEqual(['uno', 'dos']);
    expect(waiting.map((one) => timeLeft(one, now))).toEqual(['0:05', '4:32']);
  });

  it('al de la app se le hace tarde a la hora prometida', () => {
    const now = Date.parse('2026-12-31T02:00:00Z');
    const order = (createdAt: string, promisedAt: string | null): Order =>
      ({ createdAt: `2026-12-31T${createdAt}Z`, promisedAt }) as unknown as Order;
    expect(isLate(order('01:49:00', null), 10, now)).toBe(true);
    expect(isLate(order('01:51:00', null), 10, now)).toBe(false);
    expect(isLate(order('01:30:00', '2026-12-31T02:01:00Z'), 10, now)).toBe(false);
    expect(isLate(order('01:55:00', '2026-12-31T02:00:00Z'), 10, now)).toBe(true);
  });
});
