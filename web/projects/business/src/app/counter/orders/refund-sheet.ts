import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { formatMoney, Order, OrderNumberPipe } from 'shared';
import { Change, ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { Sheet } from '../../ui/sheet';
import { ConfirmPerson } from '../../session/confirm-person';
import { methodName, METHODS } from '../method-names';
import { RefundPart, refundAsPaid } from './open-orders';
import { TransferReview } from './transfer-review';

const LIST = new Intl.ListFormat('es-MX', { type: 'conjunction' });

/** Devolver lo que sobra de un pedido. Pide confirmar quién es antes de sacar el dinero. */
@Component({
  selector: 'app-refund-sheet',
  imports: [ConfirmPerson, OrderNumberPipe, ProblemNote, Sheet, TransferReview],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .total {
      margin-bottom: 16px;
      font: 400 48px/1.1 var(--font-display);
    }

    .stack {
      display: grid;
      gap: 12px;
    }

    .stack .button {
      justify-content: space-between;
      min-height: 68px;
      font-size: 19px;
    }

    h3 {
      font: 700 18px/1.3 var(--font-text);
    }
  `,
  template: `
    <app-sheet [heading]="'Devolver pedido ' + (order() | orderNumber)" (closed)="close()">
      <p class="total">{{ money(amount()) }}</p>
      <div class="stack">
        @if (!shop.can('refund')) {
          <p>No tienes permiso. Pídelo a {{ shop.whoCan('refund') }}.</p>
        } @else if (pendingTransfers().length > 0) {
          <p>Primero revisa si cayó la transferencia. Si no cayó, no hay nada que devolver.</p>
          @for (payment of pendingTransfers(); track payment.id) {
            <app-transfer-review [order]="order()" [payment]="payment" />
          }
        } @else if (chosen()) {
          <app-confirm-person [saving]="action.busy()" (confirmed)="refund()" />
        } @else {
          <h3>¿Cómo lo devuelves?</h3>
          @for (option of options(); track option.name) {
            <button type="button" class="button" (click)="chosen.set(option.parts)">
              {{ option.name }} <span>{{ option.detail }}</span>
            </button>
          }
        }
        <app-problem-note [message]="action.problem()" />
      </div>
    </app-sheet>
  `,
})
export class RefundSheet {
  readonly order = input.required<Order>();
  readonly closed = output();

  private readonly notices = inject(Notices);
  protected readonly shop = inject(ShopStore);
  protected readonly action = new Action();
  protected readonly money = formatMoney;
  protected readonly chosen = signal<readonly RefundPart[] | null>(null);

  protected readonly amount = computed(() => Math.max(0, -(this.order().balance ?? 0)));
  protected readonly pendingTransfers = computed(() =>
    (this.order().payments ?? []).filter(
      (payment) => payment.verifiedAt === null && payment.voidedAt === null,
    ),
  );

  /** Primero, igual que como pagó. Después, todo por una sola forma. */
  protected readonly options = computed(() => {
    const amount = this.amount();
    const asPaid = refundAsPaid(this.order());
    const single = asPaid.length === 1 ? asPaid[0].method : null;
    return [
      {
        name: 'Como pagó',
        detail: LIST.format(
          asPaid.map((part) =>
            single
              ? methodName(part.method)
              : `${methodName(part.method)} ${formatMoney(part.amount)}`,
          ),
        ),
        parts: asPaid,
      },
      ...METHODS.filter((entry) => entry.method !== single).map((entry) => ({
        name: entry.name,
        detail: formatMoney(amount),
        parts: [{ method: entry.method, amount }],
      })),
    ];
  });

  protected close(): void {
    if (!this.action.busy()) {
      this.closed.emit();
    }
  }

  protected async refund(): Promise<void> {
    const changes = (this.chosen() ?? []).map((part): Change => ({
      type: 'payment.add',
      payload: {
        orderId: this.order().id,
        paymentId: crypto.randomUUID(),
        kind: 'refund',
        method: part.method,
        amount: part.amount,
      },
    }));
    const amount = this.amount();
    const refunded = await this.action.run(async () => {
      await this.shop.send(...changes);
    });
    if (refunded) {
      this.notices.show(`Devolviste ${formatMoney(amount)}`);
      this.closed.emit();
    }
  }
}
