import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  Brand,
  describeOptions,
  formatMoney,
  Icon,
  keepAwake,
  orderNumber,
  OrderNumberPipe,
  ProductPhoto,
} from 'shared';
import { AddMore } from '../add-more/add-more';
import { StoreHours } from '../hours/store-hours';
import { InstallCard } from '../install/install-card';
import { NoticeCard } from '../notices/notice-card';
import { READ_PHONE } from '../notices/phone';
import { CancelPickup } from '../pickup/cancel-pickup';
import { Cart } from '../pickup/cart';
import { PickupAnswer } from '../pickup/pickup-answer';
import { PickupPass } from '../pickup/pickup-pass';
import { PlaceCard } from '../pickup/place-card';
import { NoticePage } from '../notice-page/notice-page';
import { rememberOrder } from './last-order';
import { headlineOf, hintOf, paymentOf, stepsOf } from './headline';
import { PageItem } from './order-page.types';
import { OrderStore } from './order-store';
import { ReadyAlert } from './ready-alert';

const MINUTE_MS = 60_000;

/**
 * Lo que abre el QR, o lo que sigue de ordenar desde la app: si ya lo aceptaron, cuánto falta, qué pidió y cómo enterarse
 * cuando esté listo.
 */
@Component({
  selector: 'app-order-page',
  imports: [
    AddMore,
    Brand,
    CancelPickup,
    Icon,
    InstallCard,
    NoticeCard,
    NoticePage,
    OrderNumberPipe,
    PickupAnswer,
    PickupPass,
    PlaceCard,
    ProductPhoto,
    RouterLink,
    StoreHours,
  ],
  providers: [OrderStore, ReadyAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'tone()' },
  styleUrl: './order-page.css',
  templateUrl: './order-page.html',
})
export class OrderPage {
  /** Los dos vienen en la dirección. */
  readonly business = input.required<string>();
  readonly token = input.required<string>();

  protected readonly orders = inject(OrderStore);
  private readonly alert = inject(ReadyAlert);
  private readonly cart = inject(Cart);
  private readonly router = inject(Router);

  protected readonly link = computed(() => ({ business: this.business(), token: this.token() }));
  protected readonly order = this.orders.order;
  protected readonly pickup = this.orders.pickup;
  protected readonly asking = computed(() => this.pickup()?.status === 'pending');

  /** La tienda no lo tomó, o el cliente se arrepintió. */
  protected readonly refused = computed(() => this.pickup() !== null && !this.asking());
  protected readonly waits = computed(() => this.asking() || this.order()?.status === 'open');
  protected readonly tone = computed(() =>
    this.refused() ? 'cancelled' : (this.order()?.status ?? (this.asking() ? 'open' : 'loading')),
  );
  private readonly now = signal(Date.now());
  protected readonly headline = computed(() => {
    const order = this.order();
    return order === null ? '' : headlineOf(order, this.now() + this.orders.clockOffset());
  });
  protected readonly hint = computed(() => {
    const order = this.order();
    return order === null ? null : hintOf(order, this.orders.store()?.place ?? null);
  });

  /** Su número, mientras tenga un QR que enseñar: ordenó desde la app, ya lo aceptaron y falta que lo recoja. */
  protected readonly pass = computed(() => {
    const order = this.order();
    const waits = order?.status === 'open' || order?.status === 'ready';
    return waits && order.promisedAt !== null ? orderNumber(order) : null;
  });

  /** Lo mismo se ve antes y después de que lo acepten. */
  protected readonly items = computed(() => (this.order() ?? this.pickup())?.items ?? []);
  protected readonly total = computed(() => (this.order() ?? this.pickup())?.total ?? 0);

  /** A dónde ir por él, mientras falte recogerlo. */
  protected readonly place = computed(() =>
    this.refused() || this.order()?.status === 'delivered'
      ? null
      : (this.orders.store()?.place ?? null),
  );
  protected readonly steps = computed(() => {
    const order = this.order();
    return order === null ? [] : stepsOf(order);
  });
  protected readonly payment = computed(() => {
    const order = this.order();
    return order === null ? `Pagas ${formatMoney(this.total())} al recoger` : paymentOf(order);
  });

  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  protected readonly canStayAwake = 'wakeLock' in navigator;
  protected readonly awake = signal(false);
  protected readonly isAndroid = inject(READ_PHONE)().isAndroid;
  protected readonly money = formatMoney;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(this.alert.prepare());

    effect(() => {
      const link = this.link();
      untracked(() => {
        this.orders.open(link);
      });
    });

    const clock = setInterval(() => {
      this.now.set(Date.now());
    }, MINUTE_MS);
    destroyRef.onDestroy(() => {
      clearInterval(clock);
    });

    let last: { readonly token: string; readonly status: string } | null = null;
    effect(() => {
      const [order, pickup, store] = [this.order(), this.pickup(), this.orders.store()];
      const { business, token } = untracked(this.link);
      const status = order?.status ?? pickup?.status;
      if (status === undefined || store === null) {
        return;
      }

      if (order !== null) {
        this.cart.accepted(business, token);
      } else if (status !== 'pending') {
        this.cart.returned(business, token);
      }

      this.alert.nameTab(order, store);

      // Quien abre la página cuando ya estaba listo lo ve: no hace falta que suene.
      const answered = last?.status === 'pending' && status !== 'pending' && status !== 'cancelled';
      if (last?.token === token && (answered || (status === 'ready' && last.status === 'open'))) {
        this.alert.ring();
      }

      last = { token, status };
      rememberOrder(untracked(this.link), store.name);
    });

    effect((onCleanup) => {
      if (this.awake() && this.tone() === 'open') {
        onCleanup(keepAwake());
      }
    });

    // Al tocar un aviso con la página ya abierta, el navegador pide mostrar ese pedido.
    const onMessage = (event: MessageEvent<{ readonly open?: string } | null>): void => {
      const path = event.data?.open;
      if (path?.startsWith(`/${this.business()}/`) === true) {
        void this.router.navigateByUrl(path);
      }
    };
    const worker = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
    worker?.addEventListener('message', onMessage);
    destroyRef.onDestroy(() => worker?.removeEventListener('message', onMessage));
  }

  protected optionsOf(item: PageItem): string | null {
    return item.options.length === 0
      ? null
      : describeOptions(
          item.options.map((option) => ({ ...option, optionItemId: '', priceDelta: 0 })),
        );
  }

  /** Sube a "Tu pedido": ahí se ve que ya quedó y lo que conteste Cocina. */
  protected async showRequest(): Promise<void> {
    await this.orders.reload();
    this.list()?.nativeElement.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }
}
