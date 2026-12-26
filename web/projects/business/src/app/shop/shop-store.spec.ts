import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from '../api-base-url';
import { Session } from '../session/session';
import { FakeShop } from '../testing/fake-shop';
import { LiveChanges } from './live-changes';
import { Change, ShopStore } from './shop-store';

const OPEN: Change = {
  type: 'day.open',
  payload: { salesDayId: 'dia', openingCash: 500 },
};

const sell = (orderId: string): Change => ({
  type: 'order.create',
  payload: {
    orderId,
    salesDayId: 'dia',
    folio: 1,
    publicToken: 'enlace',
    items: [{ itemId: `${orderId}-a`, productId: '@chips', optionIds: [], unitPrice: 40 }],
  },
});

/** El estado de la tableta contra un servidor en memoria, con el reloj en la mano. */
class StoreHost {
  readonly server: FakeShop;
  readonly store: ShopStore;
  private notify: (revision: number | null) => void = () => undefined;

  constructor(server?: FakeShop) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: API_URL, useValue: 'https://api.ejemplo.test' },
        {
          provide: Session,
          useValue: {
            person: signal({ id: '@owner' }),
            device: signal({ id: 'barra', role: 'counter' }),
          },
        },
        {
          provide: LiveChanges,
          useValue: {
            connect: (onChange: (revision: number | null) => void) => {
              this.notify = onChange;
              return () => undefined;
            },
          },
        },
      ],
    });
    this.server = new FakeShop(TestBed.inject(HttpTestingController), server?.state);
    this.store = TestBed.inject(ShopStore);
  }

  async start(): Promise<void> {
    const starting = this.store.start();
    await this.run(0);
    await starting;
  }

  /** Avanza el reloj contestando lo que se vaya pidiendo. */
  async run(milliseconds: number): Promise<void> {
    for (let passed = 0; passed <= milliseconds; passed += 500) {
      await this.serve();
      if (passed + 500 <= milliseconds) {
        await vi.advanceTimersByTimeAsync(500);
      }
    }
  }

  announce(): void {
    this.notify(this.server.state.revision);
  }

  private async serve(): Promise<void> {
    do {
      await vi.advanceTimersByTimeAsync(0);
    } while (this.server.serve());
  }
}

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

    await host.run(10_000);
    expect(host.store.online()).toBe(false);
  });

  it('si se recarga la página a la mitad, lo manda al volver', async () => {
    const before = new StoreHost();
    await before.start();
    before.server.network = 'down';
    void before.store.send(OPEN);
    await before.run(0);
    before.store.stop();

    const after = new StoreHost(before.server);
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
