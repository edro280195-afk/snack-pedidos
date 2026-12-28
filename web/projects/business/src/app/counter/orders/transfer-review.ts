import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { formatMoney, Order, OrderNumberPipe, Payment } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { ProblemNote } from '../../ui/problem-note';

/** Una transferencia que quedó en "Revisar después". */
@Component({
  selector: 'app-transfer-review',
  imports: [OrderNumberPipe, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 16px;
      min-height: 72px;
      padding: 10px 0;
    }

    .text {
      flex: 1 1 200px;
    }

    strong {
      display: block;
      font-size: 20px;
    }

    .button {
      padding: 0 18px;
    }

    /* En celular las dos respuestas van juntas, abajo del dato. */
    @media (max-width: 599px) {
      .text {
        flex-basis: 100%;
      }

      .button {
        flex: 1;
      }
    }
  `,
  template: `
    <div class="row">
      <span class="text">
        <strong>{{ money(payment().amount) }}</strong>
        @if (alone()) {
          Transferencia. ¿Ya cayó?
        } @else {
          Pedido {{ order() | orderNumber
          }}{{ order().customerName ? ', ' + order().customerName : '' }}
        }
      </span>
      <button type="button" class="button" [disabled]="action.busy()" (click)="resolve(false)">
        No cayó
      </button>
      <button
        type="button"
        class="button button-strong"
        [disabled]="action.busy()"
        (click)="resolve(true)"
      >
        Ya cayó
      </button>
    </div>
    <app-problem-note [message]="action.problem()" />
  `,
})
export class TransferReview {
  readonly order = input.required<Order>();
  readonly payment = input.required<Payment>();

  /** Dentro del pedido ya se sabe de quién es. */
  readonly alone = input(false);

  private readonly shop = inject(ShopStore);
  protected readonly action = new Action();
  protected readonly money = formatMoney;

  protected async resolve(received: boolean): Promise<void> {
    await this.action.run(async () => {
      await this.shop.send({
        type: 'payment.verify',
        payload: { paymentId: this.payment().id, received },
      });
    });
  }
}
