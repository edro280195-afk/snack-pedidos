import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Icon, IconName } from 'shared';
import { PersonChip } from '../session/person-chip';
import { PracticeStrip } from '../ui/practice-strip';
import { Session } from '../session/session';
import { ConnectionBar } from '../shop/connection-bar';
import { openShop } from '../shop/open-shop';
import { ShopCover } from '../shop/shop-cover';
import { ShopStore } from '../shop/shop-store';
import { SuppliesSheet } from '../supplies/supplies-sheet';
import { OpenDay } from './cash/open-day';
import { LongDay } from './long-day';
import { needsAttention } from './orders/open-orders';
import { AlertsOff } from './pickups/alerts-off';
import { PickupBar } from './pickups/pickup-bar';
import { Draft } from './sell/draft';

const SELL = { path: '/mostrador', name: 'Tomar pedido', icon: 'grid', pages: [] } as const;

/** Cada botón de la barra y las pantallas que le pertenecen: editar es parte de Abiertos, y el corte, de Caja. */
const SECTIONS: readonly {
  readonly path: string;
  readonly name: string;
  readonly icon: IconName;
  readonly pages: readonly string[];
}[] = [
  SELL,
  {
    path: '/mostrador/abiertos',
    name: 'Abiertos',
    icon: 'list',
    pages: ['/mostrador/abiertos', '/mostrador/editar'],
  },
  {
    path: '/mostrador/caja',
    name: 'Caja',
    icon: 'cash',
    pages: ['/mostrador/caja', '/mostrador/corte'],
  },
];

/** El mostrador: la barra del negocio y la pantalla de turno. Sin caja abierta, lo único que hay es abrirla. */
@Component({
  selector: 'app-counter-layout',
  imports: [
    AlertsOff,
    ConnectionBar,
    Icon,
    LongDay,
    OpenDay,
    PersonChip,
    PickupBar,
    PracticeStrip,
    RouterLink,
    RouterOutlet,
    ShopCover,
    SuppliesSheet,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.charging]': 'charging()' },
  styleUrl: './counter-layout.css',
  templateUrl: './counter-layout.html',
})
export class CounterLayout {
  protected readonly shop = inject(ShopStore);
  protected readonly session = inject(Session);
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

  /** En celular, al cobrar solo se ve el cobro. */
  protected readonly charging = computed(() => this.url().startsWith('/mostrador/cobrar'));
  protected readonly sections = SECTIONS;
  protected readonly current = computed(
    () =>
      SECTIONS.find((section) => section.pages.some((page) => this.url().startsWith(page))) ?? SELL,
  );
  protected readonly waiting = computed(
    () => this.shop.state()?.orders.filter(needsAttention).length ?? 0,
  );

  protected readonly alerts = computed(() => this.shop.state()?.stockAlerts.length ?? 0);
  protected readonly countingSupplies = signal(false);

  constructor() {
    this.draft.useFor(this.session.device()?.id ?? '');
    openShop();
  }
}
