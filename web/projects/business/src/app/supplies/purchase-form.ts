import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { formatMoney, Icon, PurchaseLine, sumMoney } from 'shared';
import { ShelfSupplier, ShelfSupply, SupplyShelf } from '../api/types';
import { NumberPad } from '../ui/number-pad';
import { describePurchase, priceFor, pricedBy } from './quantity';
import { QuantityPad } from './quantity-pad';

/** Lo que se compró, listo para guardarse. */
export interface PurchaseDraft {
  readonly supplier: ShelfSupplier | null;
  readonly lines: readonly PurchaseLine[];
  readonly total: number;
}

interface Editing {
  readonly supply: ShelfSupply;
  readonly step: 'quantity' | 'price';
  readonly isNew: boolean;
}

/** Dónde se compró, qué y cuánto costó. Sirve igual en la caja y en Administración. */
@Component({
  selector: 'app-purchase-form',
  imports: [Icon, NumberPad, QuantityPad],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './chips.css',
  styles: `
    :host {
      display: grid;
      gap: 22px;
    }

    fieldset {
      margin: 0;
      padding: 0;
      border: 0;
    }

    legend,
    h3 {
      margin-bottom: 10px;
      padding: 0;
      font: 700 19px/1.3 var(--font-text);
    }

    ul {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
      gap: 13px 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li button {
      display: flex;
      align-items: center;
      gap: 12px;
      width: 100%;
      min-height: 72px;
      padding: 10px 16px;
      border-radius: var(--radius-m);
      text-align: left;
    }

    li span {
      flex: 1;
      min-width: 0;
    }

    li strong {
      display: block;
      font-size: 19px;
      overflow-wrap: anywhere;
    }

    .step {
      display: grid;
      gap: 16px;
      justify-items: center;
    }

    .step h3 {
      margin: 0;
      font-size: 22px;
      text-align: center;
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      width: 100%;
      max-width: 360px;
    }

    .row .button {
      flex: 1 1 120px;
      min-height: 64px;
    }

    .total {
      position: sticky;
      bottom: calc(-1 * var(--sheet-bottom, 0px));
      margin: 0 calc(-1 * var(--sheet-side, 0px)) calc(-1 * var(--sheet-bottom, 0px));
      padding: 14px var(--sheet-side, 0px) var(--sheet-bottom, 0px);
      border-top: 2px solid var(--linea);
      background: var(--blanco);
    }

    .total .button {
      width: 100%;
      min-height: 68px;
    }
  `,
  template: `
    @if (editing(); as line) {
      <div class="step">
        @if (line.step === 'quantity') {
          <h3>{{ line.supply.name }}: ¿cuánto compraste?</h3>
          <app-quantity-pad
            label="Cuánto compraste"
            [supply]="line.supply"
            [buying]="true"
            [(quantity)]="quantity"
          />
        } @else {
          <h3>{{ line.supply.name }}: ¿cuánto costó todo?</h3>
          <p>{{ describe(line.supply, quantity() ?? 0) }}{{ hint() }}</p>
          <app-number-pad label="Cuánto costó" [(amount)]="price" />
        }
        <div class="row">
          <button type="button" class="button" (click)="goBack(line)">
            {{ line.step === 'price' ? 'Regresar' : 'Cancelar' }}
          </button>
          @if (line.step === 'quantity') {
            <button
              type="button"
              class="button button-primary"
              [disabled]="!quantity()"
              (click)="askPrice(line)"
            >
              Siguiente
            </button>
          } @else {
            <button
              type="button"
              class="button button-primary"
              [disabled]="price() === null"
              (click)="add(line.supply)"
            >
              Agregar
            </button>
          }
        </div>
        @if (!line.isNew && line.step === 'quantity') {
          <button type="button" class="button danger" (click)="remove(line.supply)">
            Quitar de la compra
          </button>
        }
      </div>
    } @else {
      @if (shelf().suppliers.length > 0) {
        <fieldset>
          <legend>¿Dónde compraste?</legend>
          <div class="chips">
            @for (option of shelf().suppliers; track option.id) {
              <button
                type="button"
                class="key"
                [attr.aria-pressed]="option === supplier()"
                (click)="supplier.set(option)"
              >
                {{ option.name }}
              </button>
            }
            <button
              type="button"
              class="key"
              [attr.aria-pressed]="supplier() === null"
              (click)="supplier.set(null)"
            >
              Otro lugar
            </button>
          </div>
        </fieldset>
      }
      @for (group of groups(); track group.title) {
        <section>
          <h3>{{ group.title }}</h3>
          <ul>
            @for (supply of group.supplies; track supply.id) {
              <li>
                <button
                  type="button"
                  class="key"
                  [attr.aria-pressed]="lineOf(supply) !== undefined"
                  (click)="edit(supply, lineOf(supply))"
                >
                  <span>
                    <strong>{{ supply.name }}</strong>
                    @if (lineOf(supply); as line) {
                      {{ describe(supply, line.quantity) }}, {{ money(line.price) }}
                    } @else {
                      Agregar
                    }
                  </span>
                  <al-icon [name]="lineOf(supply) ? 'edit' : 'plus'" [size]="22" />
                </button>
              </li>
            }
          </ul>
        </section>
      }
      <div class="total">
        <button
          type="button"
          class="button button-primary"
          [disabled]="saving() || total() <= 0"
          (click)="finish()"
        >
          {{ button() }} {{ money(total()) }}
        </button>
      </div>
    }
  `,
})
export class PurchaseForm {
  readonly shelf = input.required<SupplyShelf>();
  /** A quién ya se sabe que se le compró. Se puede cambiar. */
  readonly supplierId = input<string | null>(null);
  readonly button = input.required<string>();
  readonly saving = input(false);
  readonly completed = output<PurchaseDraft>();

  protected readonly money = formatMoney;
  protected readonly describe = describePurchase;
  protected readonly lines = signal<readonly PurchaseLine[]>([]);
  protected readonly editing = signal<Editing | null>(null);
  protected readonly quantity = signal<number | null>(null);
  protected readonly price = signal<number | null>(null);

  /** Si todo lo de la lista se le compra a la misma persona, lo más seguro es que sea ella. */
  protected readonly supplier = linkedSignal<ShelfSupplier | null>(() => {
    const known = this.supplierId();
    const ids = new Set(
      known === null ? this.shelf().shoppingList.map((item) => item.supplierId) : [known],
    );
    return ids.size === 1
      ? (this.shelf().suppliers.find((supplier) => ids.has(supplier.id)) ?? null)
      : null;
  });
  protected readonly total = computed(() => sumMoney(...this.lines().map((line) => line.price)));

  /** Primero lo que vende esa persona y lo que ya se iba a comprar. */
  protected readonly groups = computed(() => {
    const { supplies, shoppingList } = this.shelf();
    const supplier = this.supplier();
    const likely = new Set([
      ...(supplier?.supplies ?? []).map((item) => item.supplyId),
      ...shoppingList
        .filter((item) => supplier === null || item.supplierId === supplier.id)
        .map((item) => item.supplyId),
    ]);
    const first = supplies.filter((supply) => likely.has(supply.id));
    const others = supplies.filter((supply) => !likely.has(supply.id));
    return [
      { title: '¿Qué compraste?', supplies: first },
      { title: first.length > 0 ? 'Algo más' : '¿Qué compraste?', supplies: others },
    ].filter((group) => group.supplies.length > 0);
  });

  /** "Último precio: $45.25 por caja". */
  protected readonly hint = computed(() => {
    const supply = this.editing()?.supply;
    const last = supply && this.lastPriceOf(supply);
    return supply && last ? `. Último precio: ${formatMoney(last)} ${pricedBy(supply)}` : '';
  });

  protected lineOf(supply: ShelfSupply): PurchaseLine | undefined {
    return this.lines().find((line) => line.supplyId === supply.id);
  }

  protected edit(supply: ShelfSupply, line: PurchaseLine | undefined): void {
    const planned = this.shelf().shoppingList.find((item) => item.supplyId === supply.id);
    this.quantity.set(line?.quantity ?? planned?.quantity ?? null);
    this.price.set(line?.price ?? null);
    this.editing.set({ supply, step: 'quantity', isNew: line === undefined });
  }

  protected askPrice(line: Editing): void {
    const last = this.lastPriceOf(line.supply);
    if (line.isNew) {
      this.price.set(last === null ? null : priceFor(line.supply, this.quantity() ?? 0, last));
    }

    this.editing.set({ ...line, step: 'price' });
  }

  protected goBack(line: Editing): void {
    this.editing.set(line.step === 'price' ? { ...line, step: 'quantity' } : null);
  }

  protected add(supply: ShelfSupply): void {
    const line = {
      supplyId: supply.id,
      quantity: this.quantity() ?? 0,
      price: this.price() ?? 0,
    };
    this.lines.update((lines) => [...lines.filter((other) => other.supplyId !== supply.id), line]);
    this.editing.set(null);
  }

  protected remove(supply: ShelfSupply): void {
    this.lines.update((lines) => lines.filter((line) => line.supplyId !== supply.id));
    this.editing.set(null);
  }

  protected finish(): void {
    this.completed.emit({
      supplier: this.supplier(),
      lines: this.lines(),
      total: this.total(),
    });
  }

  private lastPriceOf(supply: ShelfSupply): number | null {
    return this.supplier()?.supplies.find((item) => item.supplyId === supply.id)?.lastPrice ?? null;
  }
}
