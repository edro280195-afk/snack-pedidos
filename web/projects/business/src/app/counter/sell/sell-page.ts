import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { describeOptions, formatMoney, Icon, ItemOption, Product } from 'shared';
import { readProblem } from '../../api/problem';
import { ShopStore } from '../../shop/shop-store';
import { Notices } from '../../ui/notices';
import { CheckoutSheet } from '../checkout/checkout-sheet';
import { ItemPhoto } from '../item-photo';
import { Draft, DraftLine, groupsOf } from './draft';
import { defaultChoice, readChoice } from './option-choice';
import { ProductSheet } from './product-sheet';

/** Tomar pedido: categorías, productos con foto y el pedido a la derecha. */
@Component({
  selector: 'app-sell-page',
  imports: [CheckoutSheet, Icon, ItemPhoto, ProductSheet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './sell-page.css',
  templateUrl: './sell-page.html',
})
export class SellPage {
  private readonly notices = inject(Notices);
  protected readonly shop = inject(ShopStore);
  protected readonly draft = inject(Draft);

  protected readonly money = formatMoney;
  protected readonly describe = describeOptions;

  private readonly products = computed(() => this.shop.state()?.catalog.products ?? []);

  /** Una categoría sin productos solo estorba. */
  protected readonly categories = computed(() =>
    (this.shop.state()?.catalog.categories ?? []).filter((category) =>
      this.products().some((product) => product.categoryId === category.id),
    ),
  );
  protected readonly categoryId = signal<string | null>(null);
  protected readonly shown = computed(() => {
    const id = this.categoryId();
    const chosen = this.categories().find((category) => category.id === id);
    return this.categories()
      .filter((category) => chosen === undefined || category === chosen)
      .flatMap((category) =>
        this.products().filter((product) => product.categoryId === category.id),
      );
  });

  /** Marcar qué se acabó, o qué ya volvió a haber. */
  protected readonly marking = signal(false);

  protected readonly picked = signal<{ product: Product; line: DraftLine | null } | null>(null);
  protected readonly pickedGroups = computed(() => {
    const picked = this.picked();
    const catalog = this.shop.state()?.catalog;
    return picked && catalog ? groupsOf(picked.product, catalog) : [];
  });
  protected readonly charging = signal(false);

  protected async tap(product: Product): Promise<void> {
    if (this.marking()) {
      await this.toggleAvailable(product);
      return;
    }

    const catalog = this.shop.state()?.catalog;
    if (!product.available || !catalog) {
      return;
    }

    const groups = groupsOf(product, catalog);
    if (groups.some((group) => group.kind === 'choice')) {
      this.picked.set({ product, line: null });
    } else {
      this.draft.add(product, readChoice(groups, defaultChoice(groups)));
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

  private async toggleAvailable(product: Product): Promise<void> {
    const available = !product.available;
    try {
      await this.shop.send({
        type: 'product.setAvailable',
        payload: { productId: product.id, available },
      });
      this.notices.show(available ? `Ya hay ${product.name}` : `${product.name}: agotado`);
    } catch (error: unknown) {
      this.notices.warn(readProblem(error).message);
    }
  }
}
