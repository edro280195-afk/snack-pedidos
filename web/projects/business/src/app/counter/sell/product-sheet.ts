import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import {
  defaultChoice,
  formatMoney,
  groupsOf,
  Icon,
  ItemOption,
  OptionPicker,
  priceOf,
  Product,
  readChoice,
  Sheet,
} from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { ItemPhoto } from '../../shop/item-photo';

/** Opciones de un producto en pantalla angosta, para agregarlo o para cambiar uno que ya está en el pedido. */
@Component({
  selector: 'app-product-sheet',
  imports: [Icon, ItemPhoto, OptionPicker, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    app-item-photo {
      --photo-size: 64px;
    }

    /* Aquí el nombre necesita todo el renglón. */
    @media (max-width: 369px) {
      app-item-photo {
        display: none;
      }
    }

    .actions {
      position: sticky;
      bottom: calc(-1 * var(--sheet-bottom));
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin: 20px calc(-1 * var(--sheet-side)) calc(-1 * var(--sheet-bottom));
      padding: 12px var(--sheet-side) calc(var(--sheet-bottom) + 4px);
      background: var(--blanco);
    }

    .actions .button {
      flex: 1 1 auto;
      min-height: 60px;
      padding: 0 14px;
    }

    .actions .button-primary {
      flex: 1 1 100%;
      min-height: 68px;
      border-radius: 20px;
      font: 400 24px/1 var(--font-display);
    }
  `,
  template: `
    <al-sheet [heading]="product().name" [light]="true" (closed)="closed.emit()">
      <app-item-photo sheetLead sizes="64px" [item]="product()" />
      <al-option-picker [groups]="groups()" [(chosen)]="chosen" />
      <div class="actions">
        @if (current()) {
          <button type="button" class="button" (click)="removed.emit()">
            <al-icon name="minus" [size]="22" /> Quitar
          </button>
          @if (product().available) {
            <button type="button" class="button" (click)="duplicated.emit()">
              <al-icon name="copy" [size]="22" /> Duplicar
            </button>
          }
        }
        <button type="button" class="button button-primary" (click)="saved.emit(options())">
          {{ current() ? 'Guardar' : 'Agregar' }} {{ money(price()) }}
        </button>
      </div>
    </al-sheet>
  `,
})
export class ProductSheet {
  readonly product = input.required<Product>();

  /** Las opciones que ya tenía, si se está cambiando uno del pedido. */
  readonly current = input<readonly ItemOption[] | null>(null);

  readonly saved = output<readonly ItemOption[]>();
  readonly duplicated = output();
  readonly removed = output();
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  protected readonly groups = computed(() => {
    const catalog = this.shop.catalog();
    return catalog ? groupsOf(this.product(), catalog) : [];
  });
  protected readonly chosen = linkedSignal<readonly string[]>(
    () => this.current()?.map((option) => option.optionItemId) ?? defaultChoice(this.groups()),
  );
  protected readonly options = computed(() => readChoice(this.groups(), this.chosen()));
  protected readonly price = computed(() => priceOf(this.product(), this.options()));

  protected readonly money = formatMoney;
}
