import { ChangeDetectionStrategy, Component, computed, model, signal } from '@angular/core';
import { formatMoney, Icon } from 'shared';
import { NumberPad } from '../../ui/number-pad';
import { Sheet } from '../../ui/sheet';
import { CashCount, DENOMINATIONS } from './cash-count';

/** De una sola denominación. Más que esto es un dedazo. */
const MAX_PIECES = 9_999;

/** Se cuentan billetes y monedas; el total se suma solo. */
@Component({
  selector: 'app-cash-counter',
  imports: [Icon, NumberPad, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    ul {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 0 28px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 72px;
      border-bottom: 2px solid var(--agua-suave);
    }

    strong {
      width: 76px;
      font-size: 21px;
    }

    li button {
      display: grid;
      place-items: center;
      min-width: 56px;
      min-height: 56px;
      border-radius: var(--radius-m);
      background: var(--agua-suave);
    }

    li button:active {
      background: var(--agua);
    }

    li button:disabled {
      opacity: 0.45;
    }

    li .quantity {
      background: var(--blanco);
      box-shadow: inset 0 0 0 2px var(--linea);
      font-size: 21px;
      font-weight: 800;
    }

    .sum {
      flex: 1;
      color: var(--gris);
      text-align: right;
    }

    .pad {
      display: grid;
      justify-items: center;
      gap: 18px;
    }

    .pad .button {
      width: 100%;
      max-width: 360px;
      min-height: 68px;
    }
  `,
  template: `
    <ul>
      @for (row of rows(); track row.value) {
        <li>
          <strong>{{ row.name }}</strong>
          <button
            type="button"
            [attr.aria-label]="'Quitar uno de ' + row.name"
            [disabled]="row.quantity === 0"
            (click)="add(row.value, -1)"
          >
            <al-icon name="minus" />
          </button>
          <button
            type="button"
            class="quantity"
            [attr.aria-label]="row.quantity + ' de ' + row.name + '. Escribir cuántos'"
            (click)="edit(row.value)"
          >
            {{ row.quantity }}
          </button>
          <button
            type="button"
            [attr.aria-label]="'Agregar uno de ' + row.name"
            (click)="add(row.value, 1)"
          >
            <al-icon name="plus" />
          </button>
          <span class="sum">{{ row.sum }}</span>
        </li>
      }
    </ul>

    @if (editing(); as value) {
      <app-sheet [heading]="'¿Cuántos de ' + money(value) + '?'" (closed)="editing.set(null)">
        <div class="pad">
          <app-number-pad label="Cuántos" [whole]="true" [(amount)]="typed" />
          <button type="button" class="button button-primary" (click)="save(value)">Listo</button>
        </div>
      </app-sheet>
    }
  `,
})
export class CashCounter {
  readonly count = model.required<CashCount>();

  protected readonly money = formatMoney;
  protected readonly editing = signal<number | null>(null);
  protected readonly typed = signal<number | null>(null);
  protected readonly rows = computed(() =>
    DENOMINATIONS.map((value) => {
      const quantity = this.count()[value] ?? 0;
      return { value, quantity, name: formatMoney(value), sum: formatMoney(value * quantity) };
    }),
  );

  /** Suma sobre lo que hay, no sobre lo que se ve: dos toques muy rápidos también son dos billetes. */
  protected add(value: number, pieces: number): void {
    this.count.update((count) => {
      const quantity = (count[value] ?? 0) + pieces;
      return { ...count, [value]: Math.min(Math.max(quantity, 0), MAX_PIECES) };
    });
  }

  protected edit(value: number): void {
    this.typed.set(null);
    this.editing.set(value);
  }

  protected save(value: number): void {
    const typed = this.typed();
    if (typed !== null) {
      this.count.update((count) => ({ ...count, [value]: Math.min(typed, MAX_PIECES) }));
    }

    this.editing.set(null);
  }
}
