import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Order, OrderNumberPipe } from 'shared';
import { CANCEL_REASONS } from '../../shop/reasons';
import { ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { ReasonSheet } from '../../ui/reason-sheet';
import { OrderActions } from './order-actions';

/** Cancelar un pedido completo, con su motivo. Se puede deshacer durante un minuto. */
@Component({
  selector: 'app-cancel-sheet',
  imports: [OrderNumberPipe, ReasonSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-reason-sheet
      [heading]="'Cancelar pedido ' + (order() | orderNumber)"
      question="¿Por qué se cancela?"
      [reasons]="reasons"
      action="Cancelar pedido"
      [danger]="true"
      [busy]="action.busy()"
      [problem]="action.problem()"
      (confirmed)="cancel($event)"
      (closed)="closed.emit()"
    />
  `,
})
export class CancelSheet {
  readonly order = input.required<Order>();
  readonly cancelled = output();
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  private readonly orders = inject(OrderActions);
  protected readonly action = new Action();
  protected readonly reasons = CANCEL_REASONS;

  protected async cancel(reason: string): Promise<void> {
    const order = this.order();
    const cancelled = await this.action.run(async () => {
      await this.shop.send({
        type: 'order.cancel',
        payload: { orderId: order.id, reason },
      });
    });
    if (cancelled) {
      this.orders.offerUndoCancel(order);
      this.cancelled.emit();
    }
  }
}
