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

/** Opciones de un producto, para agregarlo o para cambiar uno que ya está en el pedido. */
@Component({
  selector: 'app-product-sheet',
  imports: [Icon, ItemPhoto, OptionPicker, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .body {
      display: grid;
      grid-template-columns: 280px 1fr;
      gap: 28px;
      align-items: start;
    }

    app-item-photo {
      --photo-size: 100%;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      position: sticky;
      bottom: calc(-1 * var(--sheet-bottom));
      margin: 24px calc(-1 * var(--sheet-side)) calc(-1 * var(--sheet-bottom));
      padding: 16px var(--sheet-side) var(--sheet-bottom);
      background: var(--blanco);
    }

    .button-primary {
      flex: 1 1 260px;
      min-height: 68px;
    }

    .actions .button:not(.button-primary) {
      min-height: 68px;
    }

    @media (max-width: 699px) {
      .body {
        grid-template-columns: 1fr;
      }

      app-item-photo {
        --photo-size: 120px;
      }
    }
  `,
  template: `
    <al-sheet [wide]="true" [heading]="product().name" (closed)="closed.emit()">
      <div class="body">
        <app-item-photo sizes="280px" [item]="product()" />
        <al-option-picker [groups]="groups()" [(chosen)]="chosen" />
      </div>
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
