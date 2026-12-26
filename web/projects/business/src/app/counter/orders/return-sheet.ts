import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { formatMoney, Order, OrderItem } from 'shared';
import { WASTE_REASONS } from '../../shop/reasons';
import { ShopStore } from '../../shop/shop-store';
import { Action } from '../../ui/action';
import { ReasonSheet } from '../../ui/reason-sheet';

/** El cliente regresó algo que ya se había llevado. */
@Component({
  selector: 'app-return-sheet',
  imports: [ReasonSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-reason-sheet
      [heading]="'Devolver ' + item().productName"
      question="¿Por qué lo devuelve?"
      [reasons]="reasons"
      [action]="'Devolver ' + money(item().unitPrice)"
      [busy]="action.busy()"
      [problem]="action.problem()"
      (confirmed)="giveBack($event)"
      (closed)="closed.emit()"
    />
  `,
})
export class ReturnSheet {
  readonly order = input.required<Order>();
  readonly item = input.required<OrderItem>();
  readonly returned = output();
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  protected readonly action = new Action();
  protected readonly money = formatMoney;
  protected readonly reasons = WASTE_REASONS;

  protected async giveBack(reason: string): Promise<void> {
    const returned = await this.action.run(async () => {
      await this.shop.send({
        type: 'item.cancel',
        payload: { orderId: this.order().id, itemId: this.item().id, reason },
      });
    });
    if (returned) {
      this.returned.emit();
    }
  }
}
