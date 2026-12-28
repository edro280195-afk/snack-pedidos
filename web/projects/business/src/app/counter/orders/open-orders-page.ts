import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Order, OrderItem } from 'shared';
import { RequestList } from '../../shop/request-list';
import { pendingRequests } from '../../shop/requests';
import { ShopStore } from '../../shop/shop-store';
import { BalanceSheet } from './balance-sheet';
import { CancelSheet } from './cancel-sheet';
import { HistorySheet } from './history-sheet';
import { OrderStep, sortFinished, sortOpen } from './open-orders';
import { OrderActions } from './order-actions';
import { OrderCard } from './order-card';
import { DetailStep, OrderDetail } from './order-detail';
import { RefundSheet } from './refund-sheet';
import { ReturnSheet } from './return-sheet';

/** Los pedidos por entregar, cobrar o devolver, y los que ya se entregaron hoy. */
@Component({
  selector: 'app-open-orders-page',
  imports: [
    BalanceSheet,
    CancelSheet,
    HistorySheet,
    OrderCard,
    OrderDetail,
    RefundSheet,
    RequestList,
    ReturnSheet,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
      padding: 16px;
    }

    h1 {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    .views {
      display: flex;
      gap: 8px;
    }

    .views button {
      min-height: 56px;
      padding: 0 20px;
      border-radius: var(--radius-m);
      background: var(--blanco);
      box-shadow: inset 0 0 0 2px var(--linea);
      font-weight: 700;
    }

    .views .active {
      background: var(--tinta);
      box-shadow: none;
      color: var(--blanco);
    }

    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(360px, 100%), 1fr));
      gap: 14px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .cards li {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
    }

    .empty {
      display: grid;
      justify-items: center;
      gap: 16px;
      padding: 80px 24px;
      text-align: center;
    }

    @media (max-width: 599px) {
      .views button {
        flex: 1;
        padding: 0 10px;
      }
    }
  `,
  template: `
    <h1>Abiertos</h1>
    <div class="views">
      <button
        type="button"
        [class.active]="!showsFinished()"
        [attr.aria-pressed]="!showsFinished()"
        (click)="showsFinished.set(false)"
      >
        Por entregar {{ open().length }}
      </button>
      <button
        type="button"
        [class.active]="showsFinished()"
        [attr.aria-pressed]="showsFinished()"
        (click)="showsFinished.set(true)"
      >
        Terminados {{ finished().length }}
      </button>
    </div>
    @if (requests().length > 0) {
      <app-request-list [requests]="requests()" />
    }

    @if (shown().length > 0) {
      <ul class="cards">
        @for (order of shown(); track order.id) {
          <li>
            <app-order-card
              [order]="order"
              [busy]="busyId() === order.id"
              (opened)="show(order, 'detail')"
              (advanced)="advance(order, $event)"
            />
          </li>
        }
      </ul>
    } @else if (showsFinished()) {
      <div class="empty">
        <h2>Todavía nada</h2>
        <p>Aquí quedan los pedidos entregados y los cancelados de hoy.</p>
      </div>
    } @else {
      <div class="empty">
        <h2>Nada pendiente</h2>
        <p>Aquí aparecen los pedidos por entregar o cobrar.</p>
        <a class="button button-primary" routerLink="/mostrador">Tomar pedido</a>
      </div>
    }

    @if (selected(); as order) {
      @switch (sheet()) {
        @case ('detail') {
          <app-order-detail
            [order]="order"
            (advanced)="sheet.set($event)"
            (returned)="returning.set($event); sheet.set('return')"
            (closed)="close()"
          />
        }
        @case ('charge') {
          <app-balance-sheet [order]="order" (closed)="close()" />
        }
        @case ('refund') {
          <app-refund-sheet [order]="order" (closed)="afterRefund(order)" />
        }
        @case ('cancel') {
          <app-cancel-sheet [order]="order" (cancelled)="close()" (closed)="sheet.set('detail')" />
        }
        @case ('history') {
          <app-history-sheet [order]="order" (closed)="sheet.set('detail')" />
        }
        @case ('return') {
          @if (returning(); as item) {
            <app-return-sheet
              [order]="order"
              [item]="item"
              (returned)="sheet.set('refund')"
              (closed)="sheet.set('detail')"
            />
          }
        }
      }
    }
  `,
})
export class OpenOrdersPage {
  private readonly shop = inject(ShopStore);
  private readonly actions = inject(OrderActions);

  protected readonly showsFinished = signal(false);
  protected readonly open = computed(() => sortOpen(this.shop.state()?.orders ?? []));
  protected readonly finished = computed(() => sortFinished(this.shop.state()?.orders ?? []));
  protected readonly shown = computed(() => (this.showsFinished() ? this.finished() : this.open()));

  /** Las contesta cocina. Si no hay, o se quedó sin internet, se contestan aquí. */
  protected readonly requests = computed(() =>
    this.shop.hasKitchen() && !this.shop.kitchenAway()
      ? []
      : pendingRequests(this.shop.state()?.orders ?? []),
  );

  /** Sigue al pedido aunque cambie desde otra pantalla, o aunque ya no esté en la lista. */
  private readonly selectedId = signal<string | null>(null);
  protected readonly selected = computed(
    () => this.shop.state()?.orders.find((order) => order.id === this.selectedId()) ?? null,
  );
  protected readonly sheet = signal<'detail' | 'return' | DetailStep>('detail');
  protected readonly returning = signal<OrderItem | null>(null);
  protected readonly busyId = signal<string | null>(null);

  protected show(order: Order, sheet: 'detail' | DetailStep): void {
    this.returning.set(null);
    this.sheet.set(sheet);
    this.selectedId.set(order.id);
  }

  protected close(): void {
    this.selectedId.set(null);
  }

  /** Si se arrepintió a medio devolver, en el pedido todavía puede recuperar el producto. */
  protected afterRefund(order: Order): void {
    if (this.returning() !== null && (order.balance ?? 0) < 0) {
      this.sheet.set('detail');
    } else {
      this.close();
    }
  }

  protected async advance(order: Order, step: OrderStep): Promise<void> {
    switch (step) {
      case 'refund':
        this.show(order, 'refund');
        return;
      case 'charge':
      case 'charge-deliver':
        this.show(order, 'charge');
        return;
      case 'deliver':
        await this.whileBusy(order, () => this.actions.deliver(order));
        return;
      case 'make':
        await this.whileBusy(order, () => this.actions.finish(order));
    }
  }

  /** Evita el doble toque en la misma tarjeta sin detener a las demás. */
  private async whileBusy(order: Order, work: () => Promise<void>): Promise<void> {
    this.busyId.set(order.id);
    await work();
    this.busyId.set(null);
  }
}
