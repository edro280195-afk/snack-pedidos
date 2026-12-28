import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import {
  formatMoney,
  groupsOf,
  Icon,
  ItemOption,
  OptionPicker,
  priceOf,
  Product,
  readChoice,
} from 'shared';
import { ItemPhoto } from '../../shop/item-photo';
import { ShopStore } from '../../shop/shop-store';

/**
 * Las opciones de lo que ya está en el pedido, en su misma columna. No tapa el menú ni hay que guardar: cada toque
 * cambia el renglón, y tocar otro producto sigue con el siguiente.
 */
@Component({
  selector: 'app-options-panel',
  imports: [Icon, ItemPhoto, OptionPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
      animation: enter var(--motion);
    }

    @keyframes enter {
      from {
        opacity: 0;
        transform: translateX(14px);
      }
    }

    header {
      display: flex;
      align-items: center;
      gap: 14px;
      padding-bottom: 12px;
    }

    app-item-photo {
      --photo-size: 66px;
    }

    h2 {
      font-size: 23px;
      overflow-wrap: break-word;
    }

    header strong {
      font-size: 20px;
    }

    al-option-picker {
      flex: 1;
      align-content: start;
      gap: 14px;
      min-height: 0;
      padding: 0 2px 26px;
      overflow: auto;
      overscroll-behavior: contain;
      mask: linear-gradient(#000 calc(100% - 26px), transparent);
    }

    .actions {
      display: grid;
      grid-template-columns: 1fr 1.15fr 1fr;
      gap: 8px;
      padding: 10px 0 6px;
    }

    .actions .button {
      gap: 6px;
      min-height: 58px;
      padding: 0 6px;
    }
  `,
  template: `
    <header>
      <app-item-photo sizes="66px" [item]="product()" />
      <div>
        <h2>{{ product().name }}</h2>
        <strong>{{ money(price()) }}</strong>
      </div>
    </header>
    <al-option-picker [groups]="groups()" [chosen]="chosen()" (chosenChange)="choose($event)" />
    <div class="actions">
      <button type="button" class="button" (click)="removed.emit()">
        <al-icon name="minus" [size]="20" /> Quitar
      </button>
      @if (product().available) {
        <button type="button" class="button" (click)="duplicated.emit()">
          <al-icon name="copy" [size]="20" /> Duplicar
        </button>
      }
      <button type="button" class="button" (click)="closed.emit()">
        <al-icon name="check" [size]="20" /> Listo
      </button>
    </div>
  `,
})
export class OptionsPanel {
  readonly product = input.required<Product>();
  readonly current = input.required<readonly ItemOption[]>();

  readonly changed = output<readonly ItemOption[]>();
  readonly duplicated = output();
  readonly removed = output();
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  protected readonly groups = computed(() => {
    const catalog = this.shop.catalog();
    return catalog ? groupsOf(this.product(), catalog) : [];
  });
  protected readonly chosen = computed(() => this.current().map((option) => option.optionItemId));
  protected readonly price = computed(() => priceOf(this.product(), this.current()));

  protected readonly money = formatMoney;

  protected choose(chosen: readonly string[]): void {
    this.changed.emit(readChoice(this.groups(), chosen));
  }
}
