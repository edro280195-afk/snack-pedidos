import { ShopState } from 'shared';
import { AppHost, device, me, person } from './app-host';
import { EXAMPLE_SHOP, FakeShop } from './fake-shop';

/** El mostrador completo, usado como lo usa la gente: tocando lo que se ve. */
export class CounterHost {
  /** Cuántas veces se tocó la pantalla. */
  taps = 0;

  private constructor(
    readonly app: AppHost,
    readonly shop: FakeShop,
  ) {}

  static async open(
    options: {
      readonly state?: Partial<ShopState>;
      readonly staffId?: string;
      readonly path?: string;
    } = {},
  ): Promise<CounterHost> {
    const state = { ...EXAMPLE_SHOP, ...options.state };
    const staff = state.people.find((one) => one.id === (options.staffId ?? '@owner'));
    if (!staff) {
      throw new Error('Esa persona no está en la tienda de ejemplo.');
    }

    const app = await AppHost.open(
      options.path ?? '/mostrador',
      me({
        device: device('counter'),
        person: person({
          id: staff.id,
          name: staff.name,
          role: staff.role,
          permissions: staff.permissions,
        }),
      }),
    );
    const host = new CounterHost(app, new FakeShop(app.http, state));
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

  async write(label: string, value: string): Promise<void> {
    await this.app.write(label, value);
  }

  /** En el teclado de cantidades o en el del PIN. */
  async type(keys: string): Promise<void> {
    await this.app.pressPin(keys);
    await this.settle();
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
