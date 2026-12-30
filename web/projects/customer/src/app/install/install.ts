import { computed, inject, Injectable, signal } from '@angular/core';
import { HomeIcon } from '../notices/home-icon';
import { READ_PHONE } from '../notices/phone';
import { OrderLink } from '../order/order-api';

/** Lo que Chrome entrega cuando la página ya se puede guardar como app. TypeScript todavía no lo trae. */
interface InstallEvent extends Event {
  prompt(): Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

/** "Ahora no" se respeta por tienda y se queda en este celular. */
const DECLINED = 'sin-guardar:';

/**
 * Cómo se guarda la tienda en este celular:
 * - `ask`: Chrome abre su propia ventana para confirmar.
 * - `steps`: iPhone solo deja hacerlo a mano; se enseñan los pasos.
 */
export type InstallWay = 'ask' | 'steps';

/** Ofrece guardar la tienda con las demás apps. Solo cuando de verdad se puede, y sin insistir. */
@Injectable({ providedIn: 'root' })
export class Install {
  private readonly homeIcon = inject(HomeIcon);
  private readonly phone = inject(READ_PHONE)();
  private readonly event = signal<InstallEvent | null>(null);
  private readonly settled = signal(isInstalled());

  readonly way = computed((): InstallWay | null => {
    if (this.settled() || this.phone.way === 'inside-app') {
      return null;
    }

    return this.phone.isApple ? 'steps' : this.event() === null ? null : 'ask';
  });

  constructor() {
    addEventListener('beforeinstallprompt', (event) => {
      // Sin esto Chrome pone su propio letrero cuando quiere, encima del pedido.
      event.preventDefault();
      this.event.set(event as InstallEvent);
    });
    addEventListener('appinstalled', () => {
      this.settled.set(true);
    });
  }

  /** Chrome pide saber antes el nombre y el icono. En iPhone se prepara hasta enseñar los pasos, porque gasta un código. */
  prepare(link: OrderLink, storeName: string): void {
    if (!this.phone.isApple && !this.settled()) {
      this.homeIcon.describe(link, storeName, null);
    }
  }

  prepareSteps(link: OrderLink, storeName: string): Promise<void> {
    return this.homeIcon.prepare(link, storeName);
  }

  async ask(): Promise<void> {
    const event = this.event();
    if (event !== null) {
      // Solo sirve una vez: si dice que no, Chrome manda otro más adelante.
      this.event.set(null);
      await event.prompt();
    }
  }

  isDeclined(business: string): boolean {
    return localStorage.getItem(DECLINED + business) !== null;
  }

  decline(business: string): void {
    localStorage.setItem(DECLINED + business, '1');
  }
}

function isInstalled(): boolean {
  return matchMedia('(display-mode: standalone)').matches;
}
