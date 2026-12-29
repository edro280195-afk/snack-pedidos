import { TestBed } from '@angular/core/testing';
import { Command, ShopState } from 'shared';
import { vi } from 'vitest';
import { TabletVault } from '../native/tablet-vault';
import { NodeDatabases } from '../testing/node-database';
import { OPEN, sell, StoreHost } from '../testing/store-host';
import { Notices } from '../ui/notices';
import { Change, ShopStore } from './shop-store';

const BASE = 'antojo-elotes-luna';

const PAID = { payments: [{ paymentId: 'pago', method: 'cash', amount: 40 }] };

/** Lo que importa que sea igual aquí y en el servidor. La revisión la pone cada quien. */
const essence = (state: ShopState | null): unknown =>
  state && {
    day: state.day,
    lastDay: state.lastDay,
    orders: state.orders.map((order) => ({ ...order, revision: 0 })),
  };

describe('La tableta con la app instalada', () => {
  let databases: NodeDatabases;
  let host: StoreHost;

  /** La misma tableta y la misma tienda. Lo único que sobrevive es lo que quedó en disco. */
  const restart = (): StoreHost => {
    host.store.stop();
    return new StoreHost({ server: host.server, vault: new TabletVault(databases.open) });
  };

  const send = async (...changes: readonly Change[]): Promise<void> => {
    for (const change of changes) {
      const sending = host.store.send(change);
      await host.run(0);
      await sending;
    }
  };

  const goOffline = async (): Promise<void> => {
    host.server.network = 'down';
    await host.run(12_000);
    expect(host.store.online()).toBe(false);
  };

  const comeBack = async (): Promise<void> => {
    host.server.network = 'ok';
    await host.run(12_000);
    expect(host.store.online()).toBe(true);
  };

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ now: new Date('2026-12-26T20:00:00Z') });
    databases = new NodeDatabases();
    host = new StoreHost({ vault: new TabletVault(databases.open) });
  });

  afterEach(() => {
    TestBed.inject(ShopStore).stop();
    vi.useRealTimers();
  });

  it('sin internet abre caja, toma 20 pedidos, edita, entrega y se reinicia; al volver, el servidor queda igual', async () => {
    await host.start();
    await goOffline();
    await send(OPEN);
    for (let number = 1; number <= 20; number++) {
      const id = `p${String(number)}`;
      const payments = [{ paymentId: `${id}-pago`, method: 'cash', amount: 40 }];
      await send(sell(id, number, { payments }));
      await vi.advanceTimersByTimeAsync(1_000);
    }

    await send(
      {
        type: 'order.addItems',
        payload: {
          orderId: 'p3',
          items: [{ itemId: 'p3-b', productId: '@chips', optionIds: [], unitPrice: 40 }],
        },
      },
      {
        type: 'payment.add',
        payload: { orderId: 'p3', kind: 'payment', paymentId: 'extra', method: 'card', amount: 40 },
      },
    );
    for (let number = 1; number <= 10; number++) {
      const orderId = `p${String(number)}`;
      await send(done(orderId), ...(number === 3 ? [done('p3', 'b')] : []), {
        type: 'order.deliver',
        payload: { orderId },
      });
    }

    const before = essence(host.store.state());
    expect(host.server.received).toHaveLength(0);

    host = restart();
    await host.start();
    expect(essence(host.store.state())).toEqual(before);
    await host.run(12_000);
    expect(host.store.unsent()).toBe(44);
    expect(host.store.state()?.orders).toHaveLength(20);

    // La primera vez que vuelve, la respuesta se pierde: se manda otra vez y no se repite nada.
    host.server.network = 'lost';
    await host.run(10_000);
    await comeBack();

    expect(host.store.unsent()).toBe(0);
    expect(host.server.received).toHaveLength(44);
    expect(host.server.state.orders.filter((order) => order.status === 'delivered')).toHaveLength(
      10,
    );
    expect(essence(host.server.state)).toEqual(before);
    expect(essence(host.store.state())).toEqual(before);
    expect(databases.count(BASE, 'outbox')).toBe(0);
    expect(databases.count(BASE, 'local_order')).toBe(20);
  });

  it('abre sin internet con lo último que supo, y sigue de ahí', async () => {
    await host.start();
    host.server.kitchenSeenAt = new Date().toISOString();
    await send(OPEN, sell('uno'));
    await host.run(10_000);
    const before = essence(host.store.state());

    host.server.network = 'down';
    host = restart();
    await host.start();
    expect(host.store.problem()).toBeNull();
    expect(essence(host.store.state())).toEqual(before);
    expect(host.store.hasKitchen()).toBe(true);
    await host.run(12_000);
    await send(sell('dos', 2));
    expect(host.store.state()?.orders).toHaveLength(2);
  });

  it('lo confirmado que aún no se volvía a pedir tampoco se pierde al reiniciar', async () => {
    await host.start();
    await send(OPEN);
    const sending = host.store.send(sell('uno'));
    // Se confirma, pero la tableta se apaga antes de leer los cambios.
    await vi.advanceTimersByTimeAsync(0);
    const call = host.server.http.expectOne((request) => request.url.endsWith('/commands'));
    const { commands } = call.request.body as { readonly commands: readonly Command[] };
    const results = commands.map((command) => host.server.apply(command));
    call.flush({ serverTime: new Date().toISOString(), revision: 3, results });
    await vi.advanceTimersByTimeAsync(0);
    await sending;

    host.server.network = 'down';
    host = restart();
    await host.start();
    expect(host.store.state()?.orders.map((order) => order.id)).toEqual(['uno']);
    expect(host.store.unsent()).toBe(0);
  });

  it('de lo vendido sin internet, uno que no pasa no detiene a los demás', async () => {
    await host.start();
    await send(OPEN);
    await goOffline();
    host.server.filtered = /passwd'/;
    await send(
      sell('uno', 1, { customerName: 'Ana (la alta)' }),
      sell('dos', 2, { customerName: "../etc/passwd'" }),
      sell('tres', 3, { customerName: "O'Connor" }),
    );

    await comeBack();
    await host.run(10_000);

    expect(host.server.state.orders.map((order) => order.customerName)).toEqual([
      'Ana (la alta)',
      'etc passwd',
      "O'Connor",
    ]);
    expect(host.server.received).toHaveLength(4);
    expect(host.store.unsent()).toBe(0);
    expect(databases.count(BASE, 'outbox')).toBe(0);
  });

  it('si no se pudo guardar en la tableta, no dice que se vendió', async () => {
    await host.start();
    await goOffline();
    databases.failNext = true;
    await expect(host.store.send(OPEN)).rejects.toThrow('No se pudo guardar. Intenta de nuevo.');
    expect(host.store.state()?.day).toBeNull();
    expect(databases.count(BASE, 'outbox')).toBe(0);

    await send(OPEN);
    expect(host.store.state()?.day?.id).toBe('dia');
  });

  it('con internet lento no hace esperar: contesta con lo que calculó y avisa al terminar', async () => {
    await host.start();
    await send(OPEN);
    const sending = host.store.send(sell('uno'));
    await vi.advanceTimersByTimeAsync(2_500);
    const [result] = await sending;
    expect([result.status, result.folio]).toEqual(['applied', 1]);
    expect(host.store.online()).toBe(true);
    expect(host.store.catchingUp()).toBe(true);

    await host.run(0);
    expect(host.store.catchingUp()).toBe(false);
    expect(TestBed.inject(Notices).notice()?.message).toBe('Todo al corriente');
    expect(host.server.state.orders).toHaveLength(1);
  });

  it('usa su letra solo sin internet y si hay otro mostrador, también después de reiniciar', async () => {
    host.server.otherCounters = [
      { id: 'otra', name: 'Mostrador 1', seenAt: '2026-12-26T19:59:00Z' },
    ];
    await host.start();
    expect(host.store.folioLetter()).toBeNull();

    await goOffline();
    expect(host.store.folioLetter()).toBe('B');
    host = restart();
    await host.start();
    await host.run(12_000);
    expect(host.store.folioLetter()).toBe('B');
    expect(host.store.otherCounters().map((counter) => counter.name)).toEqual(['Mostrador 1']);

    host.server.otherCounters = [];
    await comeBack();
    await goOffline();
    expect(host.store.folioLetter()).toBeNull();
  });

  it('avisa si el servidor cambió un número que el cliente ya oyó', async () => {
    await host.start();
    await send(OPEN);
    await goOffline();
    await send(sell('mio'));
    host.server.apply({ ...commandFor('ajeno') });
    const warn = vi.spyOn(TestBed.inject(Notices), 'warn');
    await comeBack();

    expect(host.store.state()?.orders.map((order) => [order.id, order.folio])).toEqual([
      ['ajeno', 1],
      ['mio', 2],
    ]);
    expect(warn).toHaveBeenCalledWith('El pedido 1 ahora es el 2');
  });

  it('lo que el servidor ya no acepta queda por revisar y se puede volver a enviar', async () => {
    await host.start();
    await send(OPEN);
    await goOffline();
    await send(sell('uno', 1, PAID), done('uno'), {
      type: 'order.deliver',
      payload: { orderId: 'uno' },
    });
    // Otra tableta hizo el corte mientras tanto.
    const { day } = host.server.state;
    host.server.state = { ...host.server.state, day: null, revision: 50 };
    await comeBack();

    expect(host.store.state()?.orders).toHaveLength(0);
    expect(host.store.refused().map((entry) => [entry.command.type, entry.code])).toEqual([
      ['order.create', 'day_not_open'],
      ['item.setDone', expect.any(String)],
      ['order.deliver', expect.any(String)],
    ]);

    host = restart();
    await host.start();
    await host.run(0);
    expect(host.store.refused()).toHaveLength(3);
    await expect(host.store.resend(host.store.refused())).rejects.toThrow('Primero abre la caja');
    expect(host.store.refused()).toHaveLength(3);

    host.server.state = { ...host.server.state, day, revision: 51 };
    host.announce();
    await host.run(0);
    const resending = host.store.resend(host.store.refused());
    await host.run(1_000);
    await resending;
    expect(host.store.refused()).toHaveLength(0);
    expect(host.server.state.orders.map((order) => [order.id, order.status])).toEqual([
      ['uno', 'delivered'],
    ]);
    expect(databases.count(BASE, 'refused')).toBe(0);
  });

  it('descartar lo que estaba por revisar también se recuerda', async () => {
    await host.start();
    await send(OPEN);
    await goOffline();
    await send(sell('uno'));
    host.server.state = { ...host.server.state, day: null, revision: 50 };
    await comeBack();
    await host.store.dismiss(host.store.refused());

    host = restart();
    await host.start();
    expect(host.store.refused()).toHaveLength(0);
  });

  it('un cambio que el servidor no entiende no detiene a los demás', async () => {
    await host.start();
    await send(OPEN);
    await goOffline();
    await send(sell('uno'), sell('raro', 2), sell('tres', 3));
    host.server.malformed = 'raro';
    await comeBack();

    expect(host.server.state.orders.map((order) => order.id)).toEqual(['uno', 'tres']);
    expect(host.store.refused().map((entry) => entry.reason)).toEqual(['No se entendió']);
    expect(host.store.unsent()).toBe(0);
  });

  it('manda en lotes de 100, en orden', async () => {
    await host.start();
    await send(OPEN);
    await goOffline();
    for (let number = 1; number <= 130; number++) {
      await send(sell(`p${String(number)}`, number));
    }

    await comeBack();
    expect(host.server.batches).toEqual([1, 100, 30]);
    expect(host.server.state.orders.map((order) => order.folio)).toEqual(
      Array.from({ length: 130 }, (_, index) => index + 1),
    );
  });

  it('si el dueño quita la pantalla, lo pendiente se queda guardado', async () => {
    await host.start();
    await send(OPEN);
    await goOffline();
    await send(sell('uno'));
    host.server.unlinked = true;
    await comeBackUnlinked(host);
    expect(host.store.refused()).toHaveLength(0);
    expect(databases.count(BASE, 'outbox')).toBe(1);

    // La vuelve a vincular en la misma tienda.
    host.server.unlinked = false;
    host = restart();
    host.device.set({ id: 'nueva', role: 'counter', letter: 'A' });
    await host.start();
    await host.run(0);
    expect(host.server.state.orders.map((order) => order.id)).toEqual(['uno']);
  });

  it('lo de una tienda nunca se ve ni se manda en otra', async () => {
    await host.start();
    await send(OPEN);
    await goOffline();
    await send(sell('uno'));
    const { received } = host.server;
    const before = received.length;

    host.device.set({ id: 'en-otra-tienda', role: 'counter', letter: 'A' });
    host.business.set({ slug: 'mariscos-sol' });
    host.server.network = 'ok';
    host.server.state = { ...host.server.state, day: null, orders: [], revision: 1 };
    await host.start();
    await host.run(12_000);

    expect(received).toHaveLength(before);
    expect(host.store.state()?.orders).toHaveLength(0);
    expect(host.store.unsent()).toBe(0);
    expect(databases.names).toEqual([BASE, 'antojo-mariscos-sol']);
    expect(databases.count(BASE, 'outbox')).toBe(1);
    expect(databases.count('antojo-mariscos-sol', 'outbox')).toBe(0);
  });

  it('abre lo que guardó una versión de la app que no sabía de insumos', async () => {
    // Al guardarse como texto, lo que no está definido desaparece.
    const saved = { ...host.server.state, stockAlerts: undefined };
    host.server.state = saved as unknown as ShopState;
    await host.start();
    await goOffline();

    host = restart();
    await host.start();

    expect(host.store.state()?.stockAlerts).toEqual([]);
  });

  it('si la tableta pasa de Cocina a Mostrador, vuelve a pedir todo', async () => {
    await host.start();
    await send(OPEN);
    host = restart();
    host.device.set({ id: 'cocina', role: 'kitchen', letter: null });
    host.server.network = 'down';
    await host.start();
    expect(host.store.state()).toBeNull();
    expect(host.store.problem()).toContain('Sin internet');
  });

  it('cada corte de internet se reporta una vez, aunque se reinicie a la mitad', async () => {
    await host.start();
    await send(OPEN);
    await goOffline();
    await send(sell('uno'));
    await host.run(60_000);
    host = restart();
    await host.start();
    await host.run(30_000);
    await comeBack();
    await host.run(20_000);

    expect(host.server.outages).toHaveLength(1);
    const [outage] = host.server.outages;
    expect(outage).toMatchObject({ pendingCommands: 1 });
    expect(Date.parse(outage.cameBackAt) - Date.parse(outage.wentOfflineAt)).toBeGreaterThan(
      90_000,
    );
  });

  it('quien entró sin internet solo puede lo que permite la pantalla', async () => {
    await host.start();
    expect(host.store.can('refund')).toBe(true);
    host.unconfirmed.set(true);
    expect(host.store.can('refund')).toBe(false);
    expect(host.store.can('see_difference')).toBe(false);
    expect(host.store.can('sell')).toBe(true);
    expect(host.store.can('run_sales_day')).toBe(true);
  });
});

const done = (orderId: string, item = 'a'): Change => ({
  type: 'item.setDone',
  payload: { orderId, itemId: `${orderId}-${item}`, done: true },
});

async function comeBackUnlinked(host: StoreHost): Promise<void> {
  host.server.network = 'ok';
  await host.run(15_000);
}

const commandFor = (orderId: string): Parameters<StoreHost['server']['apply']>[0] => ({
  commandId: `otro-${orderId}`,
  staffMemberId: '@cashier',
  occurredAt: new Date(Date.now() - 60_000).toISOString(),
  ...sell(orderId),
});
