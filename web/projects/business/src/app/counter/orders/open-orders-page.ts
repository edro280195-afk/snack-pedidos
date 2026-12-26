import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Order } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { BalanceSheet } from './balance-sheet';
import { OrderStep, sortOpen } from './open-orders';
import { OrderActions } from './order-actions';
import { OrderCard } from './order-card';
import { OrderDetail } from './order-detail';
import { RefundSheet } from './refund-sheet';

/** Los pedidos por entregar, cobrar o devolver. */
@Component({
  selector: 'app-open-orders-page',
  imports: [BalanceSheet, OrderCard, OrderDetail, RefundSheet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      padding: 16px;
    }

    h1 {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    ul {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(360px, 100%), 1fr));
      gap: 14px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: grid;
    }

    .empty {
      display: grid;
      justify-items: center;
      gap: 16px;
      padding: 96px 24px;
      text-align: center;
    }
  `,
  template: `
    <h1>Abiertos</h1>
    @if (orders().length > 0) {
      <ul>
        @for (order of orders(); track order.id) {
          <li>
            <app-order-card
              [order]="order"
              [busy]="busyId() === order.id"
              (opened)="open(order, 'detail')"
              (advanced)="advance(order, $event)"
            />
          </li>
        }
      </ul>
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
            (charge)="sheet.set('charge')"
            (refund)="sheet.set('refund')"
            (closed)="close()"
          />
        }
        @case ('charge') {
          <app-balance-sheet [order]="order" (closed)="close()" />
        }
        @case ('refund') {
          <app-refund-sheet [order]="order" (closed)="close()" />
        }
      }
    }
  `,
})
export class OpenOrdersPage {
  private readonly shop = inject(ShopStore);
  private readonly actions = inject(OrderActions);

  protected readonly orders = computed(() => sortOpen(this.shop.state()?.orders ?? []));

  /** Sigue al pedido aunque cambie desde otra pantalla, o aunque ya no esté en la lista. */
  private readonly selectedId = signal<string | null>(null);
  protected readonly selected = computed(
    () => this.shop.state()?.orders.find((order) => order.id === this.selectedId()) ?? null,
  );
  protected readonly sheet = signal<'detail' | 'charge' | 'refund'>('detail');
  protected readonly busyId = signal<string | null>(null);

  protected open(order: Order, sheet: 'detail' | 'charge' | 'refund'): void {
    this.sheet.set(sheet);
    this.selectedId.set(order.id);
  }

  protected close(): void {
    this.selectedId.set(null);
  }

  protected async advance(order: Order, step: OrderStep): Promise<void> {
    switch (step) {
      case 'refund':
        this.open(order, 'refund');
        return;
      case 'charge':
      case 'charge-deliver':
        this.open(order, 'charge');
        return;
      case 'show-qr':
        this.open(order, 'detail');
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
