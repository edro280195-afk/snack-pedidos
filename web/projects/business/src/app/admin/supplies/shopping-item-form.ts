import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { formatMoney } from 'shared';
import { AdminSupply, ShoppingItem } from '../../api/types';
import { measuresOf } from '../../supplies/quantity';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { entryOf, QuantityEntry, QuantityField, readEntry } from './quantity-field';
import { SuppliesStore } from './supplies-store';

/** Cuánto hay que comprar y dónde. Las dos cosas pueden quedar pendientes. */
@Component({
  selector: 'app-shopping-item-form',
  imports: [ProblemNote, QuantityField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', '../../supplies/chips.css'],
  styles: `
    .price {
      margin: 0 4px;
      font-weight: 500;
    }
  `,
  template: `
    <div class="stack">
      <div class="field">
        ¿Cuánto vas a comprar?
        <app-quantity-field
          label="Cuánto vas a comprar"
          [measures]="measures()"
          [(entry)]="entry"
        />
      </div>
      @if (store.suppliers().length > 0) {
        <div class="field" role="group" aria-label="Dónde lo compras">
          ¿Dónde lo compras?
          <div class="chips">
            @for (option of places(); track option.id) {
              <button
                type="button"
                class="key"
                [attr.aria-pressed]="supplierId() === option.id"
                (click)="supplierId.set(option.id)"
              >
                {{ option.name }}
                @if (option.price) {
                  <span class="price">{{ option.price }}</span>
                }
                @if (option.isCheapest) {
                  &ngsp;<span class="tag attention">Más barato</span>
                }
              </button>
            }
            <button
              type="button"
              class="key"
              [attr.aria-pressed]="supplierId() === null"
              (click)="supplierId.set(null)"
            >
              Sin proveedor
            </button>
          </div>
        </div>
      }
      <app-problem-note [message]="problem() ?? action.problem()" />
      @if (item()) {
        <button type="button" class="button danger" [disabled]="action.busy()" (click)="remove()">
          Quitar de la lista
        </button>
      }
      <div class="sheet-foot">
        <button
          type="button"
          class="button button-primary"
          [disabled]="action.busy()"
          (click)="save()"
        >
          Guardar
        </button>
      </div>
    </div>
  `,
})
export class ShoppingItemForm {
  readonly supply = input.required<AdminSupply>();

  /** Nulo si todavía no está en la lista. */
  readonly item = input.required<ShoppingItem | null>();
  readonly finished = output();

  protected readonly store = inject(SuppliesStore);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly problem = signal<string | null>(null);
  protected readonly measures = computed(() => measuresOf(this.supply()));
  protected readonly entry = linkedSignal<QuantityEntry>(() =>
    entryOf(this.item()?.quantity ?? null, this.measures()),
  );

  /** Primero quien lo vende, con su último precio. Con dos precios o más, se dice cuál es el mejor. */
  protected readonly places = computed(() => {
    const places = this.store.suppliers().map(({ id, name, supplies }) => {
      const sold = supplies.find((item) => item.supplyId === this.supply().id);
      return { id, name, sells: sold !== undefined, last: sold?.lastPrice ?? null };
    });
    const prices = places.flatMap(({ last }) => (last === null ? [] : [last]));
    const lowest = Math.min(...prices);
    const differ = prices.some((price) => price > lowest);
    return places
      .sort((one, other) => Number(other.sells) - Number(one.sells))
      .map((place) => ({
        ...place,
        price: place.last === null ? null : formatMoney(place.last),
        isCheapest: differ && place.last === lowest,
      }));
  });

  /** Si solo una persona lo vende, es a ella. */
  protected readonly supplierId = linkedSignal<string | null>(() => {
    const item = this.item();
    if (item) {
      return item.supplierId;
    }

    const sellers = this.store
      .suppliers()
      .filter(({ supplies }) => supplies.some((sold) => sold.supplyId === this.supply().id));
    return sellers.length === 1 ? sellers[0].id : null;
  });

  protected async save(): Promise<void> {
    const isBlank = this.entry().text.trim() === '';
    const quantity = isBlank ? null : readEntry(this.entry(), this.measures());
    this.problem.set(!isBlank && !quantity ? 'Revisa la cantidad.' : null);
    if (this.problem() !== null) {
      return;
    }

    const saved = await this.action.run(() =>
      this.store.saveShoppingItem(this.supply().id, quantity, this.supplierId()),
    );
    if (saved) {
      this.notices.show('Lista guardada');
      this.finished.emit();
    }
  }

  protected async remove(): Promise<void> {
    if (await this.action.run(() => this.store.removeShoppingItem(this.supply().id))) {
      this.notices.show('Quitado de la lista');
      this.finished.emit();
    }
  }
}
