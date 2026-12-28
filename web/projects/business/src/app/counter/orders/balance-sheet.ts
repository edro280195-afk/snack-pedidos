import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
} from '@angular/core';
import { formatMoney, Order, orderNumber, OrderNumberPipe, Sheet } from 'shared';
import { Change, ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import {
  completeParts,
  PaymentPart,
  startPayment,
  toPayload,
  totalChange,
} from '../checkout/payment-draft';
import { PaymentPanel } from '../checkout/payment-panel';

/** Cobrar lo que falta de un pedido y, si ya está listo, entregarlo de una vez. */
@Component({
  selector: 'app-balance-sheet',
  imports: [OrderNumberPipe, PaymentPanel, ProblemNote, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .total {
      margin-bottom: 16px;
      font: 400 48px/1.1 var(--font-display);
    }

    .actions {
      position: sticky;
      bottom: calc(-1 * var(--sheet-bottom));
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin: 20px calc(-1 * var(--sheet-side)) calc(-1 * var(--sheet-bottom));
      padding: 16px var(--sheet-side) var(--sheet-bottom);
      background: var(--blanco);
    }

    .actions .button {
      flex: 1 1 180px;
      min-height: 72px;
    }

    .actions .button-primary {
      flex: 2 1 260px;
      font-size: 23px;
    }
  `,
  template: `
    <al-sheet [heading]="'Cobrar pedido ' + (order() | orderNumber)" (closed)="close()">
      <p class="total">{{ money(due()) }}</p>
      <app-payment-panel [(draft)]="payment" />
      <div class="actions">
        <app-problem-note [message]="action.problem()" />
        @if (payment().parts.length > 0 && !parts()) {
          <button
            type="button"
            class="button"
            [disabled]="action.busy()"
            (click)="charge(payment().parts)"
          >
            El resto después
          </button>
        }
        <button
          type="button"
          class="button button-primary"
          [disabled]="action.busy() || !parts()"
          (click)="charge(parts() ?? [])"
        >
          {{ delivers() ? 'Cobrar y entregar' : 'Cobrar' }}
        </button>
      </div>
    </al-sheet>
  `,
})
export class BalanceSheet {
  readonly order = input.required<Order>();
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly money = formatMoney;

  protected readonly due = computed(() => this.order().balance ?? 0);
  protected readonly payment = linkedSignal(() => startPayment(this.due()));
  protected readonly parts = computed(() => completeParts(this.payment()));
  protected readonly delivers = computed(() => this.order().status === 'ready');

  constructor() {
    // Otra persona lo cobró o lo canceló mientras esta hoja estaba abierta.
    effect(() => {
      if (this.due() > 0 || this.action.busy()) {
        return;
      }

      const order = this.order();
      untracked(() => {
        const what = order.status === 'cancelled' ? 'canceló' : 'cobró';
        this.notices.warn(`El pedido ${orderNumber(order)} ya se ${what}`);
        this.closed.emit();
      });
    });
  }

  protected close(): void {
    if (!this.action.busy()) {
      this.closed.emit();
    }
  }

  protected async charge(parts: readonly PaymentPart[]): Promise<void> {
    const order = this.order();
    const change = totalChange(parts);
    const payments = parts.map((part): Change => ({
      type: 'payment.add',
      payload: { orderId: order.id, kind: 'payment', ...toPayload(part) },
    }));
    const isComplete = this.parts() !== null;
    const delivery: readonly Change[] =
      this.delivers() && isComplete
        ? [{ type: 'order.deliver', payload: { orderId: order.id } }]
        : [];
    const charged = await this.action.run(async () => {
      await this.shop.send(...payments, ...delivery);
    });
    if (charged) {
      const done = delivery.length > 0 ? 'Cobrado y entregado' : 'Cobrado';
      this.notices.show(change > 0 ? `${done}. Dale ${formatMoney(change)} de cambio` : done);
      this.closed.emit();
    }
  }
}
