import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { describeOptions, formatMoney, Icon, ItemOption, Product } from 'shared';
import { ItemPhoto } from '../../shop/item-photo';
import { ShopStore } from '../../shop/shop-store';
import { Notices } from '../../ui/notices';
import { CheckoutSheet } from '../checkout/checkout-sheet';
import { Draft, DraftLine } from './draft';
import { MenuBoard } from './menu-board';
import { quickChoice } from './option-choice';
import { ProductSheet } from './product-sheet';

/** Tomar pedido: categorías, productos con foto y el pedido a la derecha. */
@Component({
  selector: 'app-sell-page',
  imports: [CheckoutSheet, Icon, ItemPhoto, MenuBoard, ProductSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './ticket.css',
  templateUrl: './sell-page.html',
})
export class SellPage {
  private readonly shop = inject(ShopStore);
  private readonly notices = inject(Notices);
  protected readonly draft = inject(Draft);

  protected readonly money = formatMoney;
  protected readonly describe = describeOptions;

  protected readonly picked = signal<{ product: Product; line: DraftLine | null } | null>(null);
  protected readonly charging = signal(false);

  protected pick(product: Product): void {
    const options = quickChoice(product, this.shop.catalog());
    if (options === null) {
      this.picked.set({ product, line: null });
    } else {
      this.draft.add(product, options);
    }
  }

  protected save(options: readonly ItemOption[]): void {
    const picked = this.picked();
    if (picked?.line) {
      this.draft.change(picked.line.id, options);
    } else if (picked) {
      this.draft.add(picked.product, options);
    }

    this.picked.set(null);
  }

  protected duplicate(line: DraftLine): void {
    this.draft.duplicate(line.id);
    this.picked.set(null);
  }

  protected remove(line: DraftLine): void {
    const before = this.draft.lines();
    this.draft.remove(line.id);
    this.picked.set(null);
    this.notices.showUndoable(`${line.product.name} quitado`, () => {
      this.draft.restore(before);
    });
  }

  protected clear(): void {
    const before = this.draft.lines();
    this.draft.clear();
    this.notices.showUndoable('Pedido vacío', () => {
      this.draft.restore(before);
    });
  }
}
