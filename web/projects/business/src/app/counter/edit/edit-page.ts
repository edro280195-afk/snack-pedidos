import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { describeOptions, formatMoney, Icon, ItemOption, OrderNumberPipe, Product } from 'shared';
import { ItemPhoto } from '../../shop/item-photo';
import { WASTE_REASONS } from '../../shop/reasons';
import { Change, ShopStore } from '../../shop/shop-store';
import { Notices } from '../../ui/notices';
import { ReasonSheet } from '../../ui/reason-sheet';
import { CancelSheet } from '../orders/cancel-sheet';
import { RefundSheet } from '../orders/refund-sheet';
import { MenuBoard } from '../sell/menu-board';
import { quickChoice } from '../sell/option-choice';
import { ProductSheet } from '../sell/product-sheet';
import { EditDraft } from './edit-draft';
import { EditLine, editLines, EditPlan, planEdit, toCommands } from './order-edit';
import { SaveEditSheet } from './save-edit-sheet';

const KIND_NAMES: Readonly<Partial<Record<EditLine['kind'], string>>> = {
  added: 'Agregado',
  changed: 'Cambió',
  removed: 'Se quita',
  requested: 'Lo pidió el cliente',
};

type Open =
  | { readonly sheet: 'new'; readonly product: Product }
  | { readonly sheet: 'line' | 'remove-done'; readonly line: EditLine }
  | { readonly sheet: 'save'; readonly plan: EditPlan; readonly commands: readonly Change[] }
  | { readonly sheet: 'cancel' | 'refund' };

/** Un pedido ya enviado, en la misma pantalla con la que se tomó. */
@Component({
  selector: 'app-edit-page',
  imports: [
    CancelSheet,
    Icon,
    ItemPhoto,
    MenuBoard,
    OrderNumberPipe,
    ProductSheet,
    ReasonSheet,
    RefundSheet,
    RouterLink,
    SaveEditSheet,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../sell/ticket.css', './edit-page.css'],
  templateUrl: './edit-page.html',
})
export class EditPage {
  /** El pedido, en la dirección de la página. */
  readonly id = input.required<string>();

  private readonly shop = inject(ShopStore);
  private readonly draft = inject(EditDraft);
  private readonly notices = inject(Notices);
  private readonly router = inject(Router);

  protected readonly money = formatMoney;
  protected readonly describe = describeOptions;
  protected readonly kindNames = KIND_NAMES;
  protected readonly wasteReasons = WASTE_REASONS;

  protected readonly order = computed(
    () => this.shop.state()?.orders.find((order) => order.id === this.id()) ?? null,
  );
  protected readonly canEdit = computed(() => {
    const status = this.order()?.status;
    return this.shop.can('edit_orders') && (status === 'open' || status === 'ready');
  });
  protected readonly lines = computed(() => {
    const [order, catalog] = [this.order(), this.shop.catalog()];
    return order && catalog ? editLines(order, this.draft.edit(), catalog) : [];
  });
  protected readonly plan = computed(() => {
    const order = this.order();
    return order && planEdit(order, this.lines());
  });
  protected readonly hasChanges = computed(() => (this.plan()?.changes.length ?? 0) > 0);

  protected readonly open = signal<Open | null>(null);

  constructor() {
    effect(() => {
      this.draft.useFor(this.id());
    });
  }

  protected pick(product: Product): void {
    const options = quickChoice(product, this.shop.catalog());
    if (options === null) {
      this.open.set({ sheet: 'new', product });
    } else {
      this.draft.added.add(product, options);
    }
  }

  protected add(product: Product, options: readonly ItemOption[]): void {
    this.draft.added.add(product, options);
    this.open.set(null);
  }

  protected change(line: EditLine, options: readonly ItemOption[]): void {
    if (line.kind === 'added') {
      this.draft.added.change(line.id, options);
    } else {
      this.draft.change(line.id, options);
    }

    this.open.set(null);
  }

  protected duplicate(line: EditLine, product: Product): void {
    this.draft.added.add(product, line.options);
    this.open.set(null);
  }

  /** Lo que cocina ya hizo se tira: hay que decir por qué. */
  protected takeOff(line: EditLine): void {
    if (line.done) {
      this.open.set({ sheet: 'remove-done', line });
    } else {
      this.remove(line, null);
    }
  }

  protected remove(line: EditLine, reason: string | null): void {
    if (line.kind === 'added') {
      this.draft.added.remove(line.id);
    } else {
      this.draft.remove(line.id, reason);
    }

    this.open.set(null);
  }

  protected keep(line: EditLine): void {
    this.draft.keep(line.id);
  }

  protected review(): void {
    const plan = this.plan();
    if (plan) {
      this.open.set(
        plan.empties
          ? { sheet: 'cancel' }
          : { sheet: 'save', plan, commands: toCommands(plan.order, this.lines()) },
      );
    }
  }

  protected finish(refunds: boolean): void {
    this.draft.clear();
    if (refunds) {
      this.open.set({ sheet: 'refund' });
    } else {
      this.leave();
    }
  }

  protected discard(): void {
    const [url, edit] = [this.router.url, this.draft.edit()];
    this.draft.clear();
    this.leave();
    this.notices.showUndoable('Cambios descartados', () => {
      void this.router.navigateByUrl(url).then(() => {
        this.draft.restore(edit);
      });
    });
  }

  protected leave(): void {
    void this.router.navigateByUrl('/mostrador/abiertos');
  }
}
