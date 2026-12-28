import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  model,
} from '@angular/core';
import { formatMoney, Icon, Sheet } from 'shared';
import { NumberPad } from '../../ui/number-pad';
import { WideScreen } from '../../ui/wide-screen';
import { CashCount, DENOMINATIONS } from './cash-count';

/** De una sola denominación. Más que esto es un dedazo. */
const MAX_PIECES = 9_999;

/** El más chico que es billete. De aquí para abajo son monedas. */
const SMALLEST_BILL = 20;

/**
 * Se cuentan billetes y monedas; el total se suma solo. En tableta el teclado está siempre a un lado: se escribe cuántos
 * hay y "Siguiente" pasa al que sigue. En celular sale al tocar la cantidad.
 */
@Component({
  selector: 'app-cash-counter',
  imports: [Icon, NgTemplateOutlet, NumberPad, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './cash-counter.css',
  template: `
    <ul>
      @for (row of rows(); track row.value) {
        <li [class.active]="screen.wide() && active() === row.value">
          <span class="what">
            <span [class]="'piece ' + row.look" aria-hidden="true">{{ row.name }}</span>
            @if (row.quantity > 0) {
              <span class="sum">{{ row.sum }}</span>
            }
          </span>
          <button
            type="button"
            class="key"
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
            [attr.aria-current]="screen.wide() && active() === row.value ? 'true' : null"
            (click)="active.set(row.value)"
          >
            {{ row.quantity }}
          </button>
          <button
            type="button"
            class="key"
            [attr.aria-label]="'Agregar uno de ' + row.name"
            (click)="add(row.value, 1)"
          >
            <al-icon name="plus" />
          </button>
        </li>
      }
    </ul>

    <!-- Un teclado nuevo por denominación: si dos llevan lo mismo, lo escrito en una no pasa a la otra. -->
    <ng-template #pad>
      @for (value of [active()]; track value) {
        @if (value !== null) {
          <app-number-pad
            [label]="'Cuántos de ' + money(value)"
            [whole]="true"
            [amount]="count()[value] || null"
            (amountChange)="write(value, $event)"
          >
            <button
              type="button"
              class="key following"
              [disabled]="following() === null"
              (click)="active.set(following())"
            >
              Siguiente
            </button>
          </app-number-pad>
        }
      }
    </ng-template>

    @if (active(); as value) {
      @if (screen.wide()) {
        <section>
          <h2>¿Cuántos de {{ money(value) }}?</h2>
          <ng-container [ngTemplateOutlet]="pad" />
        </section>
      } @else {
        <al-sheet
          [heading]="'¿Cuántos de ' + money(value) + '?'"
          [light]="true"
          (closed)="active.set(null)"
        >
          <div class="pad"><ng-container [ngTemplateOutlet]="pad" /></div>
          <div class="sheet-foot">
            <button type="button" class="button button-primary" (click)="active.set(null)">
              Listo
            </button>
          </div>
        </al-sheet>
      }
    }
  `,
})
export class CashCounter {
  readonly count = model.required<CashCount>();

  protected readonly screen = inject(WideScreen);
  protected readonly money = formatMoney;

  /** La que se está escribiendo. En tableta siempre hay una; en celular, solo con el teclado abierto. */
  protected readonly active = linkedSignal<number | null>(() =>
    this.screen.wide() ? DENOMINATIONS[0] : null,
  );
  protected readonly following = computed(() => {
    const index = DENOMINATIONS.findIndex((value) => value === this.active());
    return index === -1 ? null : (DENOMINATIONS.at(index + 1) ?? null);
  });
  protected readonly rows = computed(() =>
    DENOMINATIONS.map((value) => {
      const quantity = this.count()[value] ?? 0;
      return {
        value,
        quantity,
        name: formatMoney(value),
        sum: formatMoney(value * quantity),
        look:
          value >= SMALLEST_BILL ? `bill b${String(value)}` : value >= 1 ? 'coin' : 'coin cents',
      };
    }),
  );

  /**
   * Suma sobre lo que hay, no sobre lo que se ve: dos toques muy rápidos también son dos billetes. En tableta el teclado
   * se va con lo que se toca, para no escribir en otro.
   */
  protected add(value: number, pieces: number): void {
    if (this.screen.wide()) {
      this.active.set(value);
    }

    this.count.update((count) => {
      const quantity = (count[value] ?? 0) + pieces;
      return { ...count, [value]: Math.min(Math.max(quantity, 0), MAX_PIECES) };
    });
  }

  protected write(value: number, pieces: number | null): void {
    this.count.update((count) => ({ ...count, [value]: Math.min(pieces ?? 0, MAX_PIECES) }));
  }
}
