import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { describeOptions, formatMoney, Icon, isActive, Order } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { ProblemNote } from '../../ui/problem-note';
import { Sheet } from '../../ui/sheet';
import { ItemPhoto } from '../item-photo';
import { OrderQr } from '../order-qr';
import { ReasonPicker } from '../reason-picker';
import { CANCEL_REASONS } from '../reasons';
import { OrderActions } from './order-actions';

/** Todo lo de un pedido: qué lleva, su QR y cancelarlo. */
@Component({
  selector: 'app-order-detail',
  imports: [Icon, ItemPhoto, OrderQr, ProblemNote, ReasonPicker, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './order-detail.css',
  templateUrl: './order-detail.html',
})
export class OrderDetail {
  readonly order = input.required<Order>();
  readonly charge = output();
  readonly refund = output();
  readonly closed = output();

  protected readonly shop = inject(ShopStore);
  protected readonly orders = inject(OrderActions);
  protected readonly action = new Action();
  protected readonly money = formatMoney;
  protected readonly describe = describeOptions;
  protected readonly isActive = isActive;
  protected readonly reasons = CANCEL_REASONS;

  protected readonly balance = computed(() => this.order().balance ?? 0);
  protected readonly isOpen = computed(
    () => this.order().status === 'open' || this.order().status === 'ready',
  );
  protected readonly cancelling = signal(false);
  protected readonly reason = signal('');

  protected async deliver(): Promise<void> {
    const order = this.order();
    this.closed.emit();
    await this.orders.deliver(order);
  }

  protected async cancel(): Promise<void> {
    const order = this.order();
    const cancelled = await this.action.run(async () => {
      await this.shop.send({
        type: 'order.cancel',
        payload: { orderId: order.id, reason: this.reason().trim() },
      });
    });
    if (cancelled) {
      this.orders.offerUndoCancel(order);
      this.closed.emit();
    }
  }
}
