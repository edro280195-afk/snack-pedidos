import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { formatMoney, orderNumber, OrderNumberPipe } from 'shared';
import { Change, ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { Sheet } from '../../ui/sheet';
import {
  completeParts,
  PaymentPart,
  startPayment,
  toPayload,
  totalChange,
} from '../checkout/payment-draft';
import { PaymentPanel } from '../checkout/payment-panel';
import { EditPlan } from './order-edit';

/** Lo que va a cambiar y cuánto se cobra o se devuelve, antes de guardarlo. */
@Component({
  selector: 'app-save-edit-sheet',
  imports: [OrderNumberPipe, PaymentPanel, ProblemNote, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .body {
      display: grid;
      gap: 24px;
      align-items: start;
    }

    .charging {
      grid-template-columns: 1fr 1.2fr;
      gap: 32px;
    }

    .result {
      margin-bottom: 14px;
      font: 400 48px/1.1 var(--font-display);
    }

    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      gap: 12px;
      padding: 12px 0;
      border-top: 2px solid var(--agua-suave);
      line-height: 1.3;
    }

    li span {
      flex: 1;
    }

    small {
      display: block;
      color: var(--gris);
      font-size: 16px;
    }

    .note {
      margin-top: 12px;
      font-weight: 700;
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

    .actions app-problem-note {
      flex: 1 1 100%;
    }

    @media (max-width: 899px) {
      .charging {
        grid-template-columns: 1fr;
        gap: 20px;
      }

      .result {
        font-size: 40px;
      }
    }
  `,
  template: `
    <app-sheet
      [wide]="plan().balance > 0"
      [heading]="'Cambios al ' + (plan().order | orderNumber)"
      (closed)="close()"
    >
      <div class="body" [class.charging]="plan().balance > 0">
        <div>
          <p class="result">{{ result() }}</p>
          <ul>
            @for (change of plan().changes; track change.id) {
              <li>
                <span>
                  <b>{{ change.verb }} {{ change.name }}</b>
                  @if (change.detail) {
                    <small>{{ change.detail }}</small>
                  }
                </span>
                @if (change.amount !== 0) {
                  <b>{{ change.amount > 0 ? '+' : '−' }}{{ money(abs(change.amount)) }}</b>
                }
              </li>
            }
          </ul>
          @if (plan().balance < 0 && !canRefund()) {
            <p class="note">El dinero lo devuelve {{ shop.whoCan('refund') }}, desde Abiertos.</p>
          }
        </div>
        @if (plan().balance > 0) {
          <app-payment-panel [(draft)]="payment" />
        }
      </div>
      <div class="actions">
        <app-problem-note [message]="action.problem()" />
        @if (plan().balance > 0) {
          <button
            type="button"
            class="button"
            [disabled]="action.busy()"
            (click)="save(payment().parts)"
          >
            {{ payment().parts.length > 0 ? 'El resto después' : 'Guardar sin cobrar' }}
          </button>
          <button
            type="button"
            class="button button-primary"
            [disabled]="action.busy() || !parts()"
            (click)="save(parts() ?? [])"
          >
            Cobrar y guardar
          </button>
        } @else if (plan().balance < 0 && canRefund()) {
          <button type="button" class="button" [disabled]="action.busy()" (click)="save([])">
            Guardar sin devolver
          </button>
          <button
            type="button"
            class="button button-primary"
            [disabled]="action.busy()"
            (click)="save([], true)"
          >
            Guardar y devolver
          </button>
        } @else {
          <button
            type="button"
            class="button button-primary"
            [disabled]="action.busy()"
            (click)="save([])"
          >
            Guardar
          </button>
        }
      </div>
    </app-sheet>
  `,
})
export class SaveEditSheet {
  /** Fijo desde que se abre la hoja: es lo que la persona leyó y aceptó. */
  readonly plan = input.required<EditPlan>();
  readonly commands = input.required<readonly Change[]>();

  /** Verdadero si sigue devolver el dinero. */
  readonly saved = output<boolean>();
  readonly closed = output();

  private readonly notices = inject(Notices);
  protected readonly shop = inject(ShopStore);
  protected readonly action = new Action();
  protected readonly money = formatMoney;
  protected readonly abs = Math.abs;

  protected readonly canRefund = computed(() => this.shop.can('refund'));
  protected readonly payment = linkedSignal(() => startPayment(Math.max(0, this.plan().balance)));
  protected readonly parts = computed(() => completeParts(this.payment()));

  protected readonly result = computed(() => {
    const { balance, difference } = this.plan();
    if (balance < 0) {
      return `Devuelve ${formatMoney(-balance)}`;
    }

    if (balance > 0) {
      // Si ya debía, "más" se leería como si solo faltara la diferencia.
      return balance === difference
        ? `Cobra ${formatMoney(balance)} más`
        : `Falta cobrar ${formatMoney(balance)}`;
    }

    return difference === 0 ? 'Cuesta lo mismo' : 'Queda pagado';
  });

  protected close(): void {
    if (!this.action.busy()) {
      this.closed.emit();
    }
  }

  protected async save(parts: readonly PaymentPart[], refunds = false): Promise<void> {
    const { order } = this.plan();
    const orderId = order.id;
    const change = totalChange(parts);
    const payments = parts.map((part): Change => ({
      type: 'payment.add',
      payload: { orderId, kind: 'payment', ...toPayload(part) },
    }));
    const saved = await this.action.run(async () => {
      await this.shop.send(...this.commands(), ...payments);
    });
    if (saved) {
      const done = `Pedido ${orderNumber(order)} guardado`;
      this.notices.show(change > 0 ? `${done}. Dale ${formatMoney(change)} de cambio` : done);
      this.saved.emit(refunds);
    }
  }
}
