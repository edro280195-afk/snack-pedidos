import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  defaultChoice,
  describeOptions,
  formatMoney,
  groupsOf,
  Icon,
  ItemOption,
  Product,
  quickChoice,
  readChoice,
  Sheet,
} from 'shared';
import { ItemPhoto } from '../../shop/item-photo';
import { ShopStore } from '../../shop/shop-store';
import { Notices } from '../../ui/notices';
import { WideScreen } from '../../ui/wide-screen';
import { Draft, DraftLine } from './draft';
import { MenuBoard } from './menu-board';
import { offMenu } from './off-menu';
import { OptionsPanel } from './options-panel';
import { ProductSheet } from './product-sheet';

/**
 * Tomar pedido. En pantalla ancha el menú y el pedido se ven a la vez: lo que se toca entra al pedido y sus opciones
 * salen al lado. En una angosta, el pedido se dobla abajo y las opciones salen encima.
 */
@Component({
  selector: 'app-sell-page',
  imports: [Icon, ItemPhoto, MenuBoard, NgTemplateOutlet, OptionsPanel, ProductSheet, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './ticket.css',
  templateUrl: './sell-page.html',
})
export class SellPage {
  private readonly shop = inject(ShopStore);
  private readonly notices = inject(Notices);
  private readonly router = inject(Router);
  protected readonly screen = inject(WideScreen);
  protected readonly draft = inject(Draft);

  protected readonly money = formatMoney;
  protected readonly describe = describeOptions;

  /** El renglón que se está cambiando. */
  protected readonly editingId = signal<string | null>(null);
  protected readonly editing = computed(
    () => this.draft.lines().find((line) => line.id === this.editingId()) ?? null,
  );

  /** En pantalla angosta: lo que todavía no entra al pedido porque falta elegirle algo. */
  protected readonly choosing = signal<Product | null>(null);
  protected readonly unfolded = signal(false);

  protected readonly counts = computed(() => {
    const counts = new Map<string, number>();
    for (const { product } of this.draft.lines()) {
      counts.set(product.id, (counts.get(product.id) ?? 0) + 1);
    }

    return counts;
  });

  protected offMenu(line: DraftLine): string | null {
    return offMenu(line, this.shop.catalog());
  }

  protected pick(product: Product): void {
    const catalog = this.shop.catalog();
    if (this.screen.wide()) {
      const groups = catalog ? groupsOf(product, catalog) : [];
      const line = this.draft.add(product, readChoice(groups, defaultChoice(groups)));
      this.editingId.set(groups.length > 0 ? line.id : null);
      return;
    }

    const options = quickChoice(product, catalog);
    if (options === null) {
      this.choosing.set(product);
    } else {
      this.draft.add(product, options);
    }
  }

  protected add(product: Product, options: readonly ItemOption[]): void {
    this.draft.add(product, options);
    this.choosing.set(null);
  }

  protected save(line: DraftLine, options: readonly ItemOption[]): void {
    this.draft.change(line.id, options);
    this.editingId.set(null);
  }

  protected duplicate(line: DraftLine): void {
    this.draft.duplicate(line.id);
    this.editingId.set(null);
  }

  protected remove(line: DraftLine): void {
    const before = this.draft.lines();
    this.draft.remove(line.id);
    this.editingId.set(null);
    this.unfolded.update((unfolded) => unfolded && before.length > 1);
    this.notices.showUndoable(`${line.product.name} quitado`, () => {
      this.draft.restore(before);
    });
  }

  protected clear(): void {
    const [before, name] = [this.draft.lines(), this.draft.customerName()];
    this.draft.clear();
    this.unfolded.set(false);
    this.notices.showUndoable('Pedido vacío', () => {
      this.draft.restore(before);
      this.draft.customerName.set(name);
    });
  }

  protected checkOut(): void {
    void this.router.navigateByUrl('/mostrador/cobrar');
  }
}
