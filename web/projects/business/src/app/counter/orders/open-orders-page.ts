import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon, Order, OrderItem, orderNumber } from 'shared';
import { RequestList } from '../../shop/request-list';
import { pendingRequests } from '../../shop/requests';
import { ShopStore } from '../../shop/shop-store';
import { Notices } from '../../ui/notices';
import { WideScreen } from '../../ui/wide-screen';
import { canUseCamera } from '../scanner/camera';
import { ScannerSheet } from '../scanner/scanner-sheet';
import { BalanceSheet } from './balance-sheet';
import { CancelSheet } from './cancel-sheet';
import { HistorySheet } from './history-sheet';
import { groupOpen, needsAttention, OrderGroup, OrderStep, sortFinished } from './open-orders';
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
    Icon,
    OrderCard,
    OrderDetail,
    RefundSheet,
    RequestList,
    ReturnSheet,
    RouterLink,
    ScannerSheet,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './open-orders-page.css',
  templateUrl: './open-orders-page.html',
})
export class OpenOrdersPage {
  private readonly shop = inject(ShopStore);
  private readonly actions = inject(OrderActions);
  private readonly notices = inject(Notices);
  protected readonly screen = inject(WideScreen);

  protected readonly showsFinished = signal(false);
  protected readonly open = computed(() =>
    groupOpen(this.shop.state()?.orders ?? [], this.shop.hasKitchen()),
  );
  protected readonly waiting = computed(() => countOrders(this.open()));
  protected readonly finished = computed(() => sortFinished(this.shop.state()?.orders ?? []));
  protected readonly shown = computed((): readonly OrderGroup[] =>
    this.showsFinished() ? [{ name: 'Terminados', orders: this.finished() }] : this.open(),
  );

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

  /** A un lado solo va un pedido que sigue en la lista: si se entregó, ya no hay nada que hacerle. */
  protected readonly docked = computed(() => {
    const order = this.selected();
    return order !== null && this.shown().some((group) => group.orders.includes(order))
      ? order
      : null;
  });
  protected readonly sheet = signal<'detail' | 'return' | DetailStep>('detail');
  protected readonly returning = signal<OrderItem | null>(null);
  protected readonly busyId = signal<string | null>(null);

  /** Quien ordenó desde la app llega con un QR: abre su pedido sin buscarlo. */
  protected readonly canScan = canUseCamera();
  protected readonly scanning = signal(false);

  protected show(order: Order, sheet: 'detail' | DetailStep): void {
    this.returning.set(null);
    this.sheet.set(sheet);
    this.selectedId.set(order.id);
  }

  protected openScanned(order: Order): void {
    this.scanning.set(false);
    this.showsFinished.set(!needsAttention(order));
    this.show(order, 'detail');
    if (order.status === 'open') {
      this.notices.show(`El pedido ${orderNumber(order)} todavía se está preparando`);
    }
  }

  /** Al terminar algo en tableta, el pedido sigue a un lado. En celular se regresa a la lista. */
  protected close(): void {
    if (this.screen.wide() && this.sheet() !== 'detail') {
      this.sheet.set('detail');
    } else {
      this.selectedId.set(null);
    }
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

const countOrders = (groups: readonly OrderGroup[]): number =>
  groups.reduce((count, group) => count + group.orders.length, 0);
