import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { formatMoney, Icon, ItemOption, OptionGroup, optionLabel, Product } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { Sheet } from '../../ui/sheet';
import { ItemPhoto } from '../../shop/item-photo';
import { groupsOf, priceOf } from './draft';
import { defaultChoice, isFull, readChoice, toggleOption } from './option-choice';

/** Opciones de un producto, para agregarlo o para cambiar uno que ya está en el pedido. */
@Component({
  selector: 'app-product-sheet',
  imports: [Icon, ItemPhoto, Sheet],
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

    h3 {
      margin-bottom: 10px;
      font: 700 19px/1.3 var(--font-text);
    }

    h3 small {
      margin-left: 6px;
      color: var(--gris);
      font-size: 16px;
      font-weight: 500;
    }

    .groups {
      display: grid;
      gap: 20px;
    }

    .options,
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }

    .options button {
      min-height: 56px;
      padding: 0 18px;
      border-radius: var(--radius-m);
      background: var(--blanco);
      box-shadow: inset 0 0 0 2px var(--linea);
      font-weight: 700;
    }

    .options .chosen {
      background: var(--tinta);
      box-shadow: none;
      color: var(--blanco);
    }

    .options button:disabled {
      opacity: 0.45;
    }

    .actions {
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
    <app-sheet [wide]="true" [heading]="product().name" (closed)="closed.emit()">
      <div class="body">
        <app-item-photo sizes="280px" [item]="product()" />
        <div class="groups">
          @for (group of groups(); track group.id) {
            <section>
              <h3>
                {{ group.name }}
                <small>{{ hint(group) }}</small>
              </h3>
              <div class="options">
                @for (option of group.options; track option.id) {
                  <button
                    type="button"
                    [class.chosen]="chosen().includes(option.id)"
                    [attr.aria-pressed]="chosen().includes(option.id)"
                    [disabled]="isFull(group, chosen()) && !chosen().includes(option.id)"
                    (click)="toggle(group, option.id)"
                  >
                    {{ label({ name: option.name, kind: group.kind }) }}
                    @if (option.priceDelta > 0) {
                      +{{ money(option.priceDelta) }}
                    }
                  </button>
                }
              </div>
            </section>
          } @empty {
            <p>Este producto no tiene opciones.</p>
          }
        </div>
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
    </app-sheet>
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
  protected readonly label = optionLabel;
  protected readonly isFull = isFull;

  protected toggle(group: OptionGroup, optionId: string): void {
    this.chosen.update((chosen) => toggleOption(group, chosen, optionId));
  }

  protected hint(group: OptionGroup): string {
    if (group.kind === 'choice') {
      return 'Elige uno';
    }

    return group.maxSelect < group.options.length ? `Hasta ${String(group.maxSelect)}` : 'Opcional';
  }
}
