import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  describeOptions,
  formatMoney,
  formatTime,
  Icon,
  isActive,
  isPastUndo,
  Order,
  OrderItem,
  orderNumber,
  OrderNumberPipe,
  Sheet,
} from 'shared';
import { ItemPhoto } from '../../shop/item-photo';
import { ShopStore } from '../../shop/shop-store';
import { findPendingTransfers } from '../cash/pending-transfers';
import { CustomerPass } from '../customer-pass';
import { CustomerPhone } from '../pickups/customer-phone';
import { OrderActions } from './order-actions';
import { TransferReview } from './transfer-review';

/** Lo que se puede abrir desde un pedido. */
export type DetailStep = 'charge' | 'refund' | 'cancel' | 'history';

/** Todo lo de un pedido: qué lleva, cómo va, su QR y lo que se puede hacer con él. */
@Component({
  selector: 'app-order-detail',
  imports: [
    CustomerPass,
    CustomerPhone,
    Icon,
    ItemPhoto,
    NgTemplateOutlet,
    OrderNumberPipe,
    RouterLink,
    Sheet,
    TransferReview,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './order-detail.css',
  templateUrl: './order-detail.html',
})
export class OrderDetail {
  readonly order = input.required<Order>();

  /** En tableta va a un lado de la lista, sin taparla. En celular, en una hoja. */
  readonly docked = input(false);
  readonly advanced = output<DetailStep>();
  readonly returned = output<OrderItem>();
  readonly closed = output();

  protected readonly shop = inject(ShopStore);
  protected readonly orders = inject(OrderActions);
  protected readonly money = formatMoney;
  protected readonly describe = describeOptions;

  protected readonly showsQr = signal(false);
  protected readonly heading = computed(() => {
    const order = this.order();
    return `Pedido ${orderNumber(order)}${order.customerName ? `, ${order.customerName}` : ''}`;
  });

  /** La hora que se le dijo a quien ordenó desde la app. */
  protected readonly promise = computed(() => {
    const { promisedAt } = this.order();
    return promisedAt && formatTime(promisedAt, this.shop.state()?.business.timezone ?? 'UTC');
  });

  /** Lo que quedó en "Revisar después" se contesta aquí mismo, sin ir a Caja. */
  protected readonly transfers = computed(() => findPendingTransfers([this.order()]));
  protected readonly balance = computed(() => this.order().balance ?? 0);
  private readonly isOpen = computed(
    () => this.order().status === 'open' || this.order().status === 'ready',
  );
  protected readonly canEdit = computed(() => this.isOpen() && this.shop.can('edit_orders'));
  protected readonly canUndoDelivery = computed(
    () => this.order().status === 'delivered' && this.isRecent(this.order().deliveredAt),
  );
  protected readonly canUndoCancel = computed(
    () => this.order().cancelReason !== null && this.isRecent(this.order().cancelledAt),
  );

  protected stateOf(item: OrderItem): string | null {
    if (item.cancelledAt !== null) {
      return item.cancelReason === null ? 'Cancelado' : `Cancelado: ${item.cancelReason}`;
    }

    switch (item.requestState) {
      case 'pending':
        return 'Lo pidió el cliente';
      case 'rejected':
        return `No se agregó: ${item.rejectReason ?? ''}`;
      default:
        return null;
    }
  }

  protected canRecover(item: OrderItem): boolean {
    return (
      this.order().cancelReason === null &&
      this.isRecent(item.cancelledAt) &&
      this.shop.can('edit_orders')
    );
  }

  protected canMark(item: OrderItem): boolean {
    return this.isOpen() && isActive(item) && this.shop.can('prepare');
  }

  protected canReturn(item: OrderItem): boolean {
    return this.order().status === 'delivered' && isActive(item) && this.shop.can('refund');
  }

  protected isOff(item: OrderItem): boolean {
    return !isActive(item) && item.requestState !== 'pending';
  }

  protected async deliver(): Promise<void> {
    const order = this.order();
    this.closed.emit();
    await this.orders.deliver(order);
  }

  private isRecent(moment: string | null): boolean {
    return moment !== null && !isPastUndo(moment, new Date(this.shop.time()).toISOString());
  }
}
