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
  OrderNumberPipe,
  ProductPhoto,
} from 'shared';
import { AddMore } from '../add-more/add-more';
import { StoreHours } from '../hours/store-hours';
import { InstallCard } from '../install/install-card';
import { NoticeCard } from '../notices/notice-card';
import { READ_PHONE } from '../notices/phone';
import { NoticePage } from '../notice-page/notice-page';
import { rememberOrder } from './last-order';
import { headlineOf, hintOf, paymentOf, stepsOf } from './headline';
import { PageItem } from './order-page.types';
import { OrderStore } from './order-store';
import { ReadyAlert } from './ready-alert';

/** Lo que abre el QR: cuánto falta, qué pidió y cómo enterarse cuando esté listo. */
@Component({
  selector: 'app-order-page',
  imports: [
    AddMore,
    Brand,
    Icon,
    InstallCard,
    NoticeCard,
    NoticePage,
    OrderNumberPipe,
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
  private readonly router = inject(Router);

  protected readonly link = computed(() => ({ business: this.business(), token: this.token() }));
  protected readonly order = this.orders.order;
  protected readonly tone = computed(() => this.order()?.status ?? 'loading');
  protected readonly headline = computed(() => {
    const order = this.order();
    return order === null ? '' : headlineOf(order);
  });
  protected readonly hint = computed(() => {
    const order = this.order();
    return order === null ? null : hintOf(order);
  });
  protected readonly steps = computed(() => {
    const order = this.order();
    return order === null ? [] : stepsOf(order);
  });
  protected readonly payment = computed(() => {
    const order = this.order();
    return order === null ? '' : paymentOf(order);
  });

  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  protected readonly canStayAwake = 'wakeLock' in navigator;
  protected readonly awake = signal(false);
  protected readonly delaysNotices = inject(READ_PHONE)().delaysNotices;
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

    let last: { readonly token: string; readonly status: string } | null = null;
    effect(() => {
      const [order, store] = [this.order(), this.orders.store()];
      const token = untracked(this.token);
      if (order === null || store === null) {
        return;
      }

      this.alert.nameTab(order, store);

      // Quien abre la página cuando ya estaba listo lo ve: no hace falta que suene.
      if (order.status === 'ready' && last?.token === token && last.status === 'open') {
        this.alert.ring();
      }

      last = { token, status: order.status };
      rememberOrder(untracked(this.business), token);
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
