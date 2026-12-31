import { computed, inject, Injectable, signal } from '@angular/core';
import { HomeIcon } from '../notices/home-icon';
import { READ_PHONE } from '../notices/phone';
import { OrderLink } from '../order/order-api';

/** Lo que Chrome entrega cuando la página ya se puede guardar como app. TypeScript todavía no lo trae. */
interface InstallEvent extends Event {
  prompt(): Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

/** "Ahora no" se respeta en este celular. */
const DECLINED = 'sin-guardar';

/**
 * Cómo se guarda Antojo Listo en este celular:
 * - `ask`: Chrome abre su propia ventana para confirmar.
 * - `steps`: iPhone solo deja hacerlo a mano; se enseñan los pasos.
 */
export type InstallWay = 'ask' | 'steps';

/** Ofrece guardar Antojo Listo con las demás apps. Solo cuando de verdad se puede, y sin insistir. */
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

  /** Para que en iPhone el icono nuevo conozca el pedido desde el que se guardó. */
  prepareSteps(link: OrderLink): Promise<void> {
    return this.homeIcon.prepare(link);
  }

  async ask(): Promise<void> {
    const event = this.event();
    if (event !== null) {
      // Solo sirve una vez: si dice que no, Chrome manda otro más adelante.
      this.event.set(null);
      await event.prompt();
    }
  }

  readonly declined = signal(localStorage.getItem(DECLINED) !== null);

  decline(): void {
    localStorage.setItem(DECLINED, '1');
    this.declined.set(true);
  }
}

function isInstalled(): boolean {
  return matchMedia('(display-mode: standalone)').matches;
}
