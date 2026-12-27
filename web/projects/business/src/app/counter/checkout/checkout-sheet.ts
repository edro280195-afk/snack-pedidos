import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { formatMoney, nextFolio, orderNumber } from 'shared';
import { newPublicToken } from '../../customer-url';
import { ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { ProblemNote } from '../../ui/problem-note';
import { Sheet } from '../../ui/sheet';
import { Draft } from '../sell/draft';
import { OrderSent } from './order-sent';
import { completeParts, PaymentPart, startPayment, toPayload, totalChange } from './payment-draft';
import { PaymentPanel } from './payment-panel';

interface Sent {
  readonly number: string;
  readonly name: string;
  readonly change: number;
  readonly token: string;
}

/** Cobrar el pedido nuevo y mandarlo a cocina, en una sola hoja. */
@Component({
  selector: 'app-checkout-sheet',
  imports: [OrderSent, PaymentPanel, ProblemNote, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .body {
      display: grid;
      grid-template-columns: 300px 1fr;
      gap: 32px;
      align-items: start;
    }

    .total {
      font: 400 60px/1.1 var(--font-display);
    }

    .who {
      display: grid;
      gap: 10px;
      margin-top: 20px;
    }

    .nameless {
      background: var(--blanco);
      box-shadow: inset 0 0 0 2px var(--linea);
    }

    .chosen {
      background: var(--tinta);
      box-shadow: none;
      color: var(--blanco);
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
      flex: 1 1 200px;
      min-height: 72px;
      font-size: 20px;
    }

    .actions .button-primary {
      flex: 2 1 300px;
      font-size: 25px;
    }

    /* Con el teclado abierto en una tableta acostada, el nombre se ve completo. */
    @media (max-height: 479px) {
      .total {
        font-size: 34px;
      }

      .who {
        margin-top: 6px;
      }

      .actions {
        margin-top: 12px;
        padding-top: 8px;
      }

      .actions .button {
        min-height: 56px;
      }
    }

    @media (max-width: 899px) {
      .body {
        grid-template-columns: 1fr;
        gap: 20px;
      }

      .total {
        font-size: 44px;
      }

      .who {
        margin-top: 10px;
      }
    }

    @media (max-width: 599px) {
      .who {
        grid-template-columns: 1fr auto;
        align-items: end;
      }

      .actions,
      .actions .button {
        gap: 8px;
      }

      .actions .button {
        flex: 1 1 0;
        min-height: 68px;
        padding: 0 10px;
        font-size: 17px;
      }

      .actions .button-primary {
        flex: 1.6 1 0;
        font-size: 21px;
      }

      .actions app-problem-note {
        flex: 1 1 100%;
      }
    }
  `,
  template: `
    @if (sent(); as order) {
      <app-order-sent
        [number]="order.number"
        [name]="order.name"
        [change]="order.change"
        [token]="order.token"
        (closed)="closed.emit()"
      />
    } @else {
      <app-sheet [wide]="true" heading="Cobrar" (closed)="close()">
        <div class="body">
          <div>
            <p class="total">{{ money(draft.total()) }}</p>
            <div class="who">
              <label class="field">
                Nombre del cliente
                <input
                  #name
                  class="input"
                  autocomplete="off"
                  autocapitalize="words"
                  maxlength="40"
                  enterkeyhint="done"
                  [value]="customerName()"
                  (input)="customerName.set(name.value)"
                  (keydown.enter)="name.blur()"
                />
              </label>
              <button
                type="button"
                class="button nameless"
                [class.chosen]="customerName().trim() === ''"
                [attr.aria-pressed]="customerName().trim() === ''"
                (click)="customerName.set('')"
              >
                Sin nombre
              </button>
            </div>
          </div>
          @if (draft.total() > 0) {
            <app-payment-panel [(draft)]="payment" />
          } @else {
            <p>Este pedido no cuesta nada. Solo envíalo.</p>
          }
        </div>
        <div class="actions">
          <app-problem-note [message]="problem()" />
          @if (draft.total() > 0) {
            <button
              type="button"
              class="button"
              [disabled]="action.busy()"
              (click)="send(payment().parts)"
            >
              {{ payment().parts.length > 0 ? 'El resto al recoger' : 'Paga al recoger' }}
            </button>
          }
          <button
            type="button"
            class="button button-primary"
            [disabled]="action.busy() || !parts()"
            (click)="send(parts() ?? [])"
          >
            {{ action.busy() ? 'Enviando…' : 'Enviar a cocina' }}
          </button>
        </div>
      </app-sheet>
    }
  `,
})
export class CheckoutSheet {
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  protected readonly draft = inject(Draft);
  protected readonly action = new Action();
  protected readonly money = formatMoney;

  protected readonly customerName = signal('');
  protected readonly payment = linkedSignal(() => startPayment(this.draft.total()));
  protected readonly parts = computed(() => completeParts(this.payment()));
  protected readonly sent = signal<Sent | null>(null);

  protected readonly problem = computed(() =>
    this.action.busy() && !this.shop.online() && !this.shop.worksOffline
      ? 'Sin internet. Se envía solo en cuanto vuelva.'
      : this.action.problem(),
  );

  /** Mientras se envía no se cierra: al volver parecería que no se guardó. */
  protected close(): void {
    if (!this.action.busy()) {
      this.closed.emit();
    }
  }

  protected async send(parts: readonly PaymentPart[]): Promise<void> {
    await this.action.run(async () => {
      const state = this.shop.state();
      const salesDayId = state?.day?.id ?? '';
      const folio = nextFolio(salesDayId, state?.orders ?? []);
      const folioLetter = this.shop.folioLetter();
      const name = this.customerName().trim();
      const token = newPublicToken();
      const results = await this.shop.send({
        type: 'order.create',
        payload: {
          orderId: crypto.randomUUID(),
          salesDayId,
          folio,
          folioLetter,
          publicToken: token,
          customerName: name || null,
          items: this.draft.lines().map((line) => ({
            itemId: line.id,
            productId: line.product.id,
            optionIds: line.options.map((option) => option.optionItemId),
            unitPrice: line.price,
          })),
          payments: parts.map(toPayload),
        },
      });
      this.sent.set({
        number: orderNumber({ folio: results.at(0)?.folio ?? folio, folioLetter }),
        name,
        change: totalChange(parts),
        token,
      });
      this.draft.clear();
    });
  }
}
