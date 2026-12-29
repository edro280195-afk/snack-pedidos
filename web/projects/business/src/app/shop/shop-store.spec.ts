import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { OPEN, sell, StoreHost } from '../testing/store-host';
import { Notices } from '../ui/notices';
import { ShopStore } from './shop-store';

describe('Estado del mostrador', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    TestBed.inject(ShopStore).stop();
    vi.useRealTimers();
  });

  it('un cambio se ve al instante y queda confirmado', async () => {
    const host = new StoreHost();
    await host.start();

    const sending = host.store.send(OPEN);
    expect(host.store.state()?.day?.openingCash).toBe(500);
    await host.run(0);
    await sending;

    expect(host.server.state.day?.id).toBe('dia');
    expect(host.store.state()?.day?.id).toBe('dia');
  });

  it('lo que las reglas no dejan ni siquiera se manda', async () => {
    const host = new StoreHost();
    await host.start();

    await expect(host.store.send(sell('uno'))).rejects.toThrow('Primero abre la caja');
    expect(host.server.received).toHaveLength(0);
  });

  it('si la respuesta se pierde, repite el mismo cambio y no se cobra dos veces', async () => {
    const host = new StoreHost();
    await host.start();
    host.server.network = 'lost';
    const sending = host.store.send(OPEN);
    await host.run(0);

    host.server.network = 'ok';
    await host.run(2_000);
    await sending;

    expect(host.server.received).toHaveLength(1);
    expect(host.store.state()?.day?.openingCash).toBe(500);
  });

  it('un nombre que el servidor confunde con un ataque se guarda sin signos y no detiene la caja', async () => {
    const host = new StoreHost();
    await host.start();
    host.server.filtered = /'\)/;
    const opening = host.store.send(OPEN);
    await host.run(0);
    await opening;

    const strange = host.store.send(sell('uno', 1, { customerName: "Robert'); DROP TABLE x" }));
    const next = host.store.send(sell('dos', 2, { customerName: 'Lupita (2)' }));
    await host.run(4_000);
    await Promise.all([strange, next]);

    expect(host.server.state.orders.map((order) => order.customerName)).toEqual([
      'Robert DROP TABLE x',
      'Lupita (2)',
    ]);
    expect(host.server.received).toHaveLength(3);
    expect(host.store.state()?.orders.map((order) => order.customerName)).toEqual([
      'Robert DROP TABLE x',
      'Lupita (2)',
    ]);
    expect(host.store.unsent()).toBe(0);
    expect(host.store.online()).toBe(true);
    expect(TestBed.inject(Notices).notice()?.message).toContain('signos raros');
  });

  it('si de verdad no hay internet, nadie pierde los signos de su nombre', async () => {
    const host = new StoreHost();
    await host.start();
    const opening = host.store.send(OPEN);
    await host.run(0);
    await opening;

    host.server.network = 'down';
    const sending = host.store.send(sell('uno', 1, { customerName: "O'Connor" }));
    await host.run(15_000);
    host.server.network = 'ok';
    await host.run(12_000);
    await sending;

    expect(host.server.state.orders[0].customerName).toBe("O'Connor");
  });

  it('sin internet avisa y no toma pedidos; al volver manda lo que quedó', async () => {
    const host = new StoreHost();
    await host.start();
    host.server.network = 'down';
    const sending = host.store.send(OPEN);
    await host.run(3_000);
    expect(host.store.online()).toBe(false);
    await expect(host.store.send(sell('uno'))).rejects.toThrow('Sin internet');

    host.server.network = 'ok';
    await host.run(10_000);
    await sending;

    expect(host.store.online()).toBe(true);
    expect(host.server.state.day?.id).toBe('dia');
  });

  it('una sola falla no es quedarse sin internet', async () => {
    const host = new StoreHost();
    await host.start();
    host.server.network = 'down';
    await host.run(10_000);
    expect(host.store.online()).toBe(true);
    host.server.network = 'ok';
    await host.run(10_000);
    expect(host.store.online()).toBe(true);
    expect(host.server.outages).toHaveLength(0);

    host.server.network = 'down';
    await host.run(12_000);
    expect(host.store.online()).toBe(false);
  });

  it('si se recarga la página a la mitad, lo manda al volver', async () => {
    const before = new StoreHost();
    await before.start();
    before.server.network = 'down';
    void before.store.send(OPEN);
    await before.run(0);
    before.store.stop();

    const after = new StoreHost({ server: before.server });
    after.server.network = 'ok';
    await after.start();

    expect(after.server.state.day?.id).toBe('dia');
    expect(after.store.state()?.day?.id).toBe('dia');
    expect(localStorage).toHaveLength(0);
  });

  it('se entera de lo que hace otro mostrador', async () => {
    const host = new StoreHost();
    await host.start();
    host.server.apply({
      commandId: 'otro',
      staffMemberId: '@cashier',
      occurredAt: new Date().toISOString(),
      ...OPEN,
    });

    host.announce();
    await host.run(0);

    expect(host.store.state()?.day?.openedBy).toBe('@cashier');
  });

  it('si no llega el aviso, se entera por la señal de cada 10 segundos', async () => {
    const host = new StoreHost();
    await host.start();
    host.server.apply({
      commandId: 'otro',
      staffMemberId: '@cashier',
      occurredAt: new Date().toISOString(),
      ...OPEN,
    });
    await host.run(10_000);

    expect(host.store.state()?.day?.id).toBe('dia');
  });

  it('si dos mostradores toman el mismo número, muestra el que asignó el servidor', async () => {
    const host = new StoreHost();
    await host.start();
    const opening = host.store.send(OPEN);
    await host.run(0);
    await opening;
    host.server.apply({
      commandId: 'otro',
      staffMemberId: '@cashier',
      occurredAt: new Date().toISOString(),
      ...sell('ajeno'),
    });

    const sending = host.store.send(sell('mio'));
    await host.run(0);
    const [result] = await sending;

    expect(result.folio).toBe(2);
    expect(host.store.state()?.orders.map((order) => [order.id, order.folio])).toEqual([
      ['ajeno', 1],
      ['mio', 2],
    ]);
  });

  it('dos cambios seguidos llegan en orden y no se cuentan dos veces', async () => {
    const host = new StoreHost();
    await host.start();
    const both = Promise.all([host.store.send(OPEN), host.store.send(sell('uno'))]);
    expect(host.store.state()?.orders).toHaveLength(1);
    await host.run(0);
    await both;

    expect(host.server.received.map((command) => command.type)).toEqual([
      'day.open',
      'order.create',
    ]);
    expect(host.store.state()?.orders).toHaveLength(1);
  });

  it('avisa si la cocina lleva más de 30 segundos sin señal', async () => {
    const host = new StoreHost();
    host.server.kitchenSeenAt = new Date().toISOString();
    await host.start();
    expect(host.store.hasKitchen()).toBe(true);
    expect(host.store.kitchenAway()).toBe(false);

    await host.run(40_000);
    expect(host.store.kitchenAway()).toBe(true);
  });
});
