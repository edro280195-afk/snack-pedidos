import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Brand, Icon } from 'shared';
import { Session } from '../session/session';
import { ShopStore } from '../shop/shop-store';
import { Notices } from '../ui/notices';
import { PersonBadge } from '../ui/person-badge';
import { OpenDay } from './cash/open-day';
import { keepAwake } from './keep-awake';
import { LongDay } from './long-day';
import { needsAttention } from './orders/open-orders';
import { Draft } from './sell/draft';

/** El mostrador: la barra del negocio y la pantalla de turno. Sin caja abierta, lo único que hay es abrirla. */
@Component({
  selector: 'app-counter-layout',
  imports: [Brand, Icon, LongDay, OpenDay, PersonBadge, RouterLink, RouterLinkActive, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './counter-layout.css',
  templateUrl: './counter-layout.html',
})
export class CounterLayout {
  protected readonly shop = inject(ShopStore);
  protected readonly session = inject(Session);
  private readonly notices = inject(Notices);
  private readonly draft = inject(Draft);
  private readonly router = inject(Router);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  /** El corte termina cerrando el día y todavía tiene que enseñar su resumen. */
  protected readonly closing = computed(() => this.url().startsWith('/mostrador/corte'));
  protected readonly waiting = computed(
    () => this.shop.state()?.orders.filter(needsAttention).length ?? 0,
  );

  constructor() {
    this.draft.useFor(this.session.device()?.id ?? '');
    void this.shop.start();
    const release = keepAwake();
    inject(DestroyRef).onDestroy(() => {
      release();
      this.shop.stop();
    });

    // El dueño le quitó el acceso mientras tenía la tableta.
    effect(() => {
      if (this.shop.state() !== null && this.shop.person() === null && this.session.person()) {
        void this.session.recover();
      }
    });
  }

  protected retry(): void {
    void this.shop.start();
  }

  protected async changePerson(): Promise<void> {
    try {
      await this.session.signOut();
    } catch {
      this.notices.warn('Sin internet. Intenta de nuevo.');
    }
  }
}
