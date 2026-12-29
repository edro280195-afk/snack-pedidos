import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { cleanText, describeOptions, formatMoney, Icon, nextFolio, orderNumber } from 'shared';
import { newPublicToken } from '../../customer-url';
import { ItemPhoto } from '../../shop/item-photo';
import { ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { ProblemNote } from '../../ui/problem-note';
import { Draft, DraftLine } from '../sell/draft';
import { offMenu, offMenuAdvice } from '../sell/off-menu';
import { OrderSent } from './order-sent';
import { completeParts, PaymentPart, startPayment, toPayload, totalChange } from './payment-draft';
import { PaymentPanel } from './payment-panel';

interface Sent {
  readonly number: string;
  readonly name: string;
  readonly change: number;
  readonly token: string;
}

/** Sin nada que cobrar, se toma el pedido primero. */
export const hasOrder: CanActivateFn = () =>
  inject(Draft).lines().length > 0 || inject(Router).parseUrl('/mostrador');

/** Cobrar el pedido nuevo y mandarlo a cocina. Es una pantalla, no una ventana: el botón Atrás regresa al pedido. */
@Component({
  selector: 'app-checkout-page',
  imports: [Icon, ItemPhoto, OrderSent, PaymentPanel, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../sell/ticket.css', './checkout-page.css'],
  templateUrl: './checkout-page.html',
})
export class CheckoutPage {
  private readonly shop = inject(ShopStore);
  private readonly router = inject(Router);
  protected readonly draft = inject(Draft);
  protected readonly action = new Action();
  protected readonly money = formatMoney;
  protected readonly describe = describeOptions;

  protected readonly payment = linkedSignal(() => startPayment(this.draft.total()));
  protected readonly parts = computed(() => completeParts(this.payment()));
  protected readonly sent = signal<Sent | null>(null);

  /** Si el menú cambió mientras tanto, se dice cuál producto estorba antes de intentar enviarlo. */
  protected readonly advice = computed(() =>
    this.action.busy() ? null : offMenuAdvice(this.draft.lines(), this.shop.catalog()),
  );
  protected readonly problem = computed(() =>
    this.action.busy() && !this.shop.online() && !this.shop.worksOffline
      ? 'Sin internet. Se envía solo en cuanto vuelva.'
      : (this.advice() ?? this.action.problem()),
  );

  protected offMenu(line: DraftLine): string | null {
    return offMenu(line, this.shop.catalog());
  }

  /** Mientras se envía no se sale: al volver parecería que no se guardó. */
  protected leave(): void {
    if (!this.action.busy()) {
      void this.router.navigateByUrl('/mostrador', { replaceUrl: true });
    }
  }

  protected async send(parts: readonly PaymentPart[]): Promise<void> {
    await this.action.run(async () => {
      const state = this.shop.state();
      const salesDayId = state?.day?.id ?? '';
      const folio = nextFolio(salesDayId, state?.orders ?? []);
      const folioLetter = this.shop.folioLetter();
      const name = cleanText(this.draft.customerName());
      const token = newPublicToken();
      const results = await this.shop.send({
        type: 'order.create',
        payload: {
          orderId: crypto.randomUUID(),
          salesDayId,
          folio,
          folioLetter,
          publicToken: token,
          customerName: name,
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
        name: name ?? '',
        change: totalChange(parts),
        token,
      });
      this.draft.clear();
    });
  }
}
