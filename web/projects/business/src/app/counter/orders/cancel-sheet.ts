import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Order, OrderNumberPipe } from 'shared';
import { CANCEL_REASONS, PICKUP_CANCEL_REASONS } from '../../shop/reasons';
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
      [reasons]="reasons()"
      action="Cancelar pedido"
      [danger]="true"
      [busy]="action.busy()"
      [problem]="action.problem()"
      (confirmed)="cancel($event)"
      (closed)="closed.emit()"
    >
      @if (isFromApp()) {
        <label class="check key">
          <input type="checkbox" [checked]="blocks()" (change)="blocks.set(!blocks())" />
          Ya no recibirle pedidos por la app
        </label>
      }
    </app-reason-sheet>
  `,
})
export class CancelSheet {
  readonly order = input.required<Order>();
  readonly cancelled = output();
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  private readonly orders = inject(OrderActions);
  protected readonly action = new Action();
  protected readonly isFromApp = computed(() => this.order().source === 'customer');
  protected readonly reasons = computed(() =>
    this.isFromApp() ? PICKUP_CANCEL_REASONS : CANCEL_REASONS,
  );

  /** Lo decide quien cancela: a veces hay una buena razón para no haber llegado. */
  protected readonly blocks = signal(false);

  protected async cancel(reason: string): Promise<void> {
    const order = this.order();
    const cancelled = await this.action.run(async () => {
      await this.shop.send({
        type: 'order.cancel',
        payload: { orderId: order.id, reason, ...(this.blocks() ? { blockCustomer: true } : {}) },
      });
    });
    if (cancelled) {
      this.orders.offerUndoCancel(order);
      this.cancelled.emit();
    }
  }
}
