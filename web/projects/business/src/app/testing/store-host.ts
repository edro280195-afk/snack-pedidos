import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { API_URL } from '../api-base-url';
import { Session } from '../session/session';
import { DeviceRole } from 'shared';
import { LiveChanges } from '../shop/live-changes';
import { Change, ShopStore } from '../shop/shop-store';
import { ShopVault } from '../shop/shop-vault';
import { FakeShop } from './fake-shop';

export const OPEN: Change = {
  type: 'day.open',
  payload: { salesDayId: 'dia', openingCash: 500 },
};

export const sell = (orderId: string, folio = 1, payload: object = {}): Change => ({
  type: 'order.create',
  payload: {
    orderId,
    salesDayId: 'dia',
    folio,
    publicToken: 'enlace',
    items: [{ itemId: `${orderId}-a`, productId: '@chips', optionIds: [], unitPrice: 40 }],
    ...payload,
  },
});

/** El estado de una pantalla contra un servidor en memoria, con el reloj en la mano. */
export class StoreHost {
  readonly server: FakeShop;
  readonly store: ShopStore;
  readonly person = signal({ id: '@owner' });
  readonly device = signal<{ id: string; role: DeviceRole; letter: string | null }>({
    id: 'barra',
    role: 'counter',
    letter: 'B',
  });
  readonly business = signal({ slug: 'elotes-luna' });
  readonly unconfirmed = signal(false);
  private notify: (revision: number | null) => void = () => undefined;

  /** Con el servidor de antes es la misma tienda; con el almacén de antes, la misma tableta después de reiniciarse. */
  constructor(options: { readonly server?: FakeShop; readonly vault?: ShopVault } = {}) {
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
            person: this.person,
            device: this.device,
            business: this.business,
            unconfirmed: this.unconfirmed,
            catchUp: () => Promise.resolve(),
          },
        },
        ...(options.vault ? [{ provide: ShopVault, useValue: options.vault }] : []),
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
    const http = TestBed.inject(HttpTestingController);
    this.server = options.server ?? new FakeShop(http);
    this.server.http = http;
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
