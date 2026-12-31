import { TestBed } from '@angular/core/testing';
import { Catalog, ShopState } from 'shared';
import { vi } from 'vitest';
import { Change, ShopStore } from '../shop/shop-store';
import { AppHost, device, me, person, Tablet } from './app-host';
import { EXAMPLE_SHOP, FakeShop } from './fake-shop';

/** Más de lo que la tableta espera una respuesta antes de seguir sola. */
const PATIENCE_MS = 10_000;

/** El mostrador o la cocina completos, usados como los usa la gente: tocando lo que se ve. */
export class ShopHost {
  /** Cuántas veces se tocó la pantalla. */
  taps = 0;
  private waited = 0;

  private constructor(
    readonly app: AppHost,
    readonly shop: FakeShop,
  ) {}

  static async open(
    options: {
      readonly state?: Partial<ShopState>;
      readonly staffId?: string;
      readonly path?: string;
      readonly role?: 'counter' | 'kitchen';
      /** La app instalada: se vende sin internet. */
      readonly tablet?: Tablet;
      readonly shop?: FakeShop;
      readonly takesPickups?: boolean;
    } = {},
  ): Promise<ShopHost> {
    const state = { ...EXAMPLE_SHOP, ...options.state };
    const staff = state.people.find((one) => one.id === (options.staffId ?? '@owner'));
    if (!staff) {
      throw new Error('Esa persona no está en la tienda de ejemplo.');
    }

    const role = options.role ?? 'counter';
    const app = await AppHost.open(
      options.path ?? (role === 'counter' ? '/mostrador' : '/cocina'),
      me({
        device: device(role),
        person: person({
          id: staff.id,
          name: staff.name,
          role: staff.role,
          permissions: staff.permissions,
        }),
      }),
      options.tablet,
    );
    const shop = options.shop ?? new FakeShop(app.http, state, role);
    shop.http = app.http;
    shop.takesPickups = options.takesPickups ?? true;
    const host = new ShopHost(app, shop);
    if (options.tablet) {
      // En la app instalada los pedidos están al día desde que se abre, antes de que alguien entre.
      const starting = TestBed.inject(ShopStore).start();
      await host.settle();
      await starting;
    }

    await host.settle();
    return host;
  }

  get text(): string {
    return this.app.text;
  }

  /** Deja que la app y el servidor terminen de hablarse. */
  async settle(): Promise<void> {
    await this.app.settle();
    while (this.shop.serve()) {
      await this.app.settle();
    }
  }

  /**
   * Espera algo que tarda de verdad: comprobar un PIN, o la respuesta que nunca llega. Se mide en tiempo y no en vueltas,
   * porque una vuelta dura distinto en cada sistema.
   */
  async waitFor(isDone: () => boolean): Promise<void> {
    const limit = performance.now() + PATIENCE_MS;
    while (!isDone() && performance.now() < limit) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      await this.settle();
    }

    if (!isDone()) {
      throw new Error(`No terminó. Se ve: ${this.text}`);
    }
  }

  async tap(...labels: readonly string[]): Promise<void> {
    for (const label of labels) {
      const control = this.app.control(label);
      if (control instanceof HTMLButtonElement && control.disabled) {
        throw new Error(`"${label}" está apagado en: ${this.text}`);
      }

      this.taps++;
      control.click();
      await this.settle();
    }
  }

  /** Da el cambio y le enseña el QR al cliente. */
  async showPass(): Promise<void> {
    await this.later(() => this.tap('Mostrar QR'));
  }

  /** Sigue con otro pedido, desde el cambio o desde el QR. */
  async nextOrder(): Promise<void> {
    await this.later(() => this.tap('Siguiente pedido'));
  }

  /** Lo que recién se abre no se deja cerrar: así un doble toque no se lleva el cambio ni el QR. */
  private async later(act: () => Promise<void>): Promise<void> {
    this.waited += 1000;
    const clock = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + this.waited);
    try {
      await act();
    } finally {
      clock.mockRestore();
    }
  }

  /** Algo que se hizo en un mostrador que no es esta pantalla. */
  async fromCounter(...changes: readonly Change[]): Promise<void> {
    for (const change of changes) {
      const result = this.shop.apply(
        {
          commandId: crypto.randomUUID(),
          staffMemberId: '@owner',
          occurredAt: new Date().toISOString(),
          ...change,
        },
        'counter',
      );
      if (result.status !== 'applied') {
        throw new Error(`No se pudo ${change.type}: ${result.code ?? ''}`);
      }
    }

    this.app.announce();
    await this.settle();
  }

  /** El dueño cambia el menú desde Administración mientras aquí se vende. */
  async changeMenu(change: (catalog: Catalog) => Catalog): Promise<void> {
    const { state } = this.shop;
    this.shop.state = {
      ...state,
      revision: state.revision + 1,
      catalog: change(state.catalog),
    };
    this.app.announce();
    await this.settle();
  }

  async write(label: string, value: string): Promise<void> {
    await this.app.write(label, value);
  }

  /** En el teclado de cantidades o en el del PIN. */
  async type(keys: string): Promise<void> {
    await this.app.pressPin(keys);
    await this.settle();
  }

  /** Se va o vuelve el internet, y la app ya se dio cuenta. */
  async setNetwork(network: 'ok' | 'down'): Promise<void> {
    this.shop.network = network;
    for (let signal = 0; signal < 2; signal++) {
      window.dispatchEvent(new Event(network === 'ok' ? 'online' : 'offline'));
      await this.settle();
    }
  }

  isDisabled(label: string): boolean {
    return (this.app.control(label) as HTMLButtonElement).disabled;
  }

  /** Abre caja contando tantos billetes de $100. */
  async openDay(hundreds: number): Promise<void> {
    for (let count = 0; count < hundreds; count++) {
      this.app.page.querySelector<HTMLButtonElement>('[aria-label="Agregar uno de $100"]')?.click();
    }

    await this.settle();
    await this.tap('Abrir caja');
  }

  /** Cuenta el cajón: { 100: 3 } son tres billetes de $100. */
  async count(pieces: Readonly<Record<number, number>>): Promise<void> {
    for (const [value, quantity] of Object.entries(pieces)) {
      const name = Number(value) < 1 ? `$${Number(value).toFixed(2)}` : `$${value}`;
      const add = this.app.page.querySelector<HTMLButtonElement>(
        `[aria-label="Agregar uno de ${name}"]`,
      );
      if (!add) {
        throw new Error(`No hay ${name} en el contador.`);
      }

      for (let count = 0; count < quantity; count++) {
        add.click();
      }
    }

    await this.settle();
  }
}
