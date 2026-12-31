import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { Location, NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { canGoBack } from './can-go-back';
import { useIconCode } from '../home/icon-code';
import { InstallCard } from '../install/install-card';
import { lastOrder, rememberOrder } from '../order/last-order';
import { OrderApi } from '../order/order-api';
import { Explorer } from './explorer';
import { MyOrder, MyOrders } from './my-orders';
import { OrderTile } from './order-tile';
import { useRefresh } from './refresh';
import { StoreFeed } from './store-feed';
import { StoreMap } from './store-map';
import { ZoneWelcome } from './zone-welcome';

/** Está en la dirección para que "atrás" lo cierre. */
const MAP = 'mapa';

/** La portada de Antojo Listo: los pedidos en curso de este celular y las tiendas de su alrededor. */
@Component({
  selector: 'app-explore-page',
  imports: [InstallCard, NgTemplateOutlet, OrderTile, RouterLink, StoreFeed, StoreMap, ZoneWelcome],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './explore-page.css',
  template: `
    @if (!entered()) {
      <p class="entering" role="status">Buscando tu pedido…</p>
    } @else if (welcomes()) {
      <app-zone-welcome>
        @if (orders().length > 0) {
          <ng-container [ngTemplateOutlet]="mine" />
        }
      </app-zone-welcome>
      <footer><a routerLink="/privacidad">Aviso de privacidad</a></footer>
    } @else {
      <app-store-feed [time]="now()" [attr.inert]="showsMap() ? '' : null" (mapAsked)="openMap()">
        @if (orders().length > 0) {
          <ng-container [ngTemplateOutlet]="mine" />
        }
        <div after class="after">
          <app-install-card [link]="null" />
          <footer><a routerLink="/privacidad">Aviso de privacidad</a></footer>
        </div>
      </app-store-feed>
      @if (showsMap()) {
        <app-store-map [time]="now()" (closed)="closeMap()" />
      }
    }
    <ng-template #mine>
      <section class="mine" aria-labelledby="mine">
        <h2 id="mine">{{ orders().length === 1 ? 'Tu pedido' : 'Tus pedidos' }}</h2>
        @for (order of orders(); track order.token) {
          <app-order-tile [mine]="order" />
        }
      </section>
    </ng-template>
  `,
})
export class ExplorePage implements OnInit {
  /** Los pone el icono guardado en inicio. */
  readonly desde = input<string>();
  readonly tienda = input<string>();
  readonly pedido = input<string>();
  readonly enlace = input<string>();
  readonly ver = input<string>();

  private readonly myOrders = inject(MyOrders);
  private readonly orderApi = inject(OrderApi);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly explorer = inject(Explorer);

  protected readonly entered = signal(false);
  protected readonly orders = signal<readonly MyOrder[]>([]);
  protected readonly welcomes = computed(
    () => this.explorer.zone() === null && !this.explorer.resuming(),
  );
  protected readonly showsMap = computed(
    () => this.ver() === MAP && (this.explorer.found()?.inZone ?? 0) > 0,
  );
  protected readonly now = useRefresh(() => {
    void this.readOrders(false);
    void this.explorer.refresh();
  });

  ngOnInit(): void {
    void this.enter();
  }

  protected openMap(): void {
    void this.router.navigate([], { queryParams: { ver: MAP } });
  }

  /** Con el mismo "atrás" del celular, para no dejar dos portadas en el historial. */
  protected closeMap(): void {
    if (canGoBack(this.location)) {
      this.location.back();
    } else {
      void this.router.navigate([], { queryParams: {}, replaceUrl: true });
    }
  }

  /** Desde el icono, con un solo pedido en curso se abre ese: es a lo que viene. */
  private async enter(): Promise<void> {
    const store = this.tienda();
    const fromIcon = store !== undefined || this.desde() === 'icono';
    if (store !== undefined) {
      await this.joinSafari(store);
    }

    if (fromIcon) {
      await this.readOrders(store !== undefined);
      const orders = this.orders();
      if (orders.length === 1) {
        const [only] = orders;
        await this.router.navigate(['/', only.business, 'p', only.token], { replaceUrl: true });
        return;
      }
    } else {
      void this.readOrders(false);
    }

    void this.explorer.start();
    this.entered.set(true);
  }

  private async joinSafari(store: string): Promise<void> {
    const [order, code] = [this.pedido(), this.enlace()];
    if (code !== undefined) {
      await useIconCode(this.orderApi, store, code);
    }

    if (order !== undefined && lastOrder(store) === null) {
      rememberOrder({ business: store, token: order }, '');
    }
  }

  private async readOrders(askLatest: boolean): Promise<void> {
    this.orders.set(await this.myOrders.read(askLatest));
  }
}
