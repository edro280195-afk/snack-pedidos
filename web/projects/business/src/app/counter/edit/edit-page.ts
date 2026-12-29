import { NgTemplateOutlet } from '@angular/common';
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
import {
  defaultChoice,
  describeOptions,
  formatMoney,
  groupsOf,
  Icon,
  ItemOption,
  OrderNumberPipe,
  orderNumber,
  Product,
  quickChoice,
  readChoice,
  Sheet,
} from 'shared';
import { ItemPhoto } from '../../shop/item-photo';
import { WASTE_REASONS } from '../../shop/reasons';
import { Change, ShopStore } from '../../shop/shop-store';
import { Notices } from '../../ui/notices';
import { ReasonSheet } from '../../ui/reason-sheet';
import { WideScreen } from '../../ui/wide-screen';
import { CancelSheet } from '../orders/cancel-sheet';
import { RefundSheet } from '../orders/refund-sheet';
import { DraftLine } from '../sell/draft';
import { MenuBoard } from '../sell/menu-board';
import { offMenu, offMenuAdvice } from '../sell/off-menu';
import { OptionsPanel } from '../sell/options-panel';
import { ProductSheet } from '../sell/product-sheet';
import { EditDraft } from './edit-draft';
import {
  EditLine,
  editLines,
  EditPlan,
  finishedMeanwhile,
  planEdit,
  toCommands,
} from './order-edit';
import { SaveEditSheet } from './save-edit-sheet';

const KIND_NAMES: Readonly<Partial<Record<EditLine['kind'], string>>> = {
  added: 'Agregado',
  changed: 'Cambió',
  removed: 'Se quita',
  requested: 'Lo pidió el cliente',
};

type Open =
  | { readonly sheet: 'new'; readonly product: Product }
  | { readonly sheet: 'remove-done'; readonly line: EditLine }
  | { readonly sheet: 'save'; readonly plan: EditPlan; readonly commands: readonly Change[] }
  | { readonly sheet: 'cancel' | 'refund' };

/** Un renglón al que todavía se le pueden cambiar las opciones. */
type Changeable = EditLine & { readonly product: Product };

/** Lo que al guardar se busca en el menú: lo agregado y lo que cambió de opciones. */
function menuParts(line: EditLine): readonly Pick<DraftLine, 'product' | 'options'>[] {
  const { kind, product, options } = line;
  return product !== null && (kind === 'added' || kind === 'changed') ? [{ product, options }] : [];
}

/** Un pedido ya enviado, en la misma pantalla con la que se tomó. */
@Component({
  selector: 'app-edit-page',
  imports: [
    CancelSheet,
    Icon,
    ItemPhoto,
    MenuBoard,
    NgTemplateOutlet,
    OptionsPanel,
    OrderNumberPipe,
    ProductSheet,
    ReasonSheet,
    RefundSheet,
    RouterLink,
    SaveEditSheet,
    Sheet,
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
  protected readonly screen = inject(WideScreen);

  protected readonly money = formatMoney;
  protected readonly describe = describeOptions;
  protected readonly kindNames = KIND_NAMES;
  protected readonly wasteReasons = WASTE_REASONS;

  protected readonly order = computed(
    () => this.shop.state()?.orders.find((order) => order.id === this.id()) ?? null,
  );
  protected readonly heading = computed(() => {
    const order = this.order();
    const name = order?.customerName ? ` de ${order.customerName}` : '';
    return order ? `Editando el ${orderNumber(order)}${name}` : '';
  });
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

  /** En pantalla angosta se empieza viendo el pedido, que es lo que se vino a cambiar. */
  protected readonly unfolded = signal(true);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editing = computed(
    () =>
      this.lines().find(
        (line): line is Changeable => line.id === this.editingId() && line.product !== null,
      ) ?? null,
  );

  protected readonly counts = computed(() => {
    const counts = new Map<string, number>();
    for (const { kind, product } of this.lines()) {
      if (product !== null && kind !== 'removed') {
        counts.set(product.id, (counts.get(product.id) ?? 0) + 1);
      }
    }

    return counts;
  });

  constructor() {
    effect(() => {
      this.draft.useFor(this.id());
    });
    effect(() => {
      this.dropFinished();
    });
  }

  protected pick(product: Product): void {
    const catalog = this.shop.catalog();
    if (this.screen.wide()) {
      const groups = catalog ? groupsOf(product, catalog) : [];
      const line = this.draft.added.add(product, readChoice(groups, defaultChoice(groups)));
      this.editingId.set(groups.length > 0 ? line.id : null);
      return;
    }

    const options = quickChoice(product, catalog);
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
  }

  protected duplicate(line: Changeable): void {
    this.draft.added.add(line.product, line.options);
    this.editingId.set(null);
  }

  /** Lo que cocina ya hizo se tira: hay que decir por qué. */
  protected takeOff(line: EditLine): void {
    this.editingId.set(null);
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

  /** Si cocina lo termina antes de guardar, el producto regresa al pedido: se dice, para que nadie crea que falló. */
  private dropFinished(): void {
    const [order, catalog] = [this.order(), this.shop.catalog()];
    const finished =
      order && catalog && this.canEdit()
        ? finishedMeanwhile(order, this.draft.edit(), catalog)
        : [];
    if (finished.length === 0) {
      return;
    }

    for (const line of finished) {
      this.draft.forget(line.id);
    }

    const one = finished.length === 1;
    const what = one ? finished[0].name : `${String(finished.length)} productos`;
    const next = finished.some((line) => line.kind === 'removed')
      ? `Para ${one ? 'quitarlo' : 'quitarlos'}, di por qué.`
      : `Ya no se ${one ? 'cambia' : 'cambian'}.`;
    this.notices.warn(`Cocina ya hizo ${what}. ${next}`);
  }

  protected offMenu(line: EditLine): string | null {
    const part = menuParts(line).at(0);
    return part ? offMenu(part, this.shop.catalog()) : null;
  }

  protected review(): void {
    const plan = this.plan();
    const advice = offMenuAdvice(this.lines().flatMap(menuParts), this.shop.catalog());
    if (advice !== null) {
      this.notices.warn(advice);
    } else if (plan) {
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
