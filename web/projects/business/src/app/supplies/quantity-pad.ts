import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  model,
} from '@angular/core';
import { SupplyMeasure } from 'shared';
import { NumberPad } from '../ui/number-pad';
import { formatQuantity, Measure, measuresOf, startingMeasure, toBase } from './quantity';

/** Teclado para contar: el número se queda y se puede decir si son bolsas, kilos o gramos. */
@Component({
  selector: 'app-quantity-pad',
  imports: [NumberPad],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './chips.css',
  styles: `
    :host {
      display: grid;
      gap: 14px;
      width: 100%;
      max-width: 360px;
      margin: 0 auto;
    }

    .chips button {
      flex: 1;
    }

    p {
      min-height: 25px;
      color: var(--gris);
      font-weight: 700;
      text-align: right;
    }
  `,
  template: `
    @if (measures().length > 1) {
      <div class="chips" role="group" aria-label="Medida">
        @for (option of measures(); track option.name) {
          <button
            type="button"
            [class.chosen]="option === measure()"
            [attr.aria-pressed]="option === measure()"
            (click)="choose(option)"
          >
            {{ option.name }}
          </button>
        }
      </div>
    }
    <app-number-pad
      [label]="label() + ', ' + measure().name.toLowerCase()"
      [whole]="measure().size === 1"
      [plain]="true"
      [amount]="amount()"
      (amountChange)="write($event)"
    />
    @if (measures().length > 1) {
      <p>{{ total() }}</p>
    }
  `,
})
export class QuantityPad {
  readonly label = input.required<string>();
  readonly supply = input.required<SupplyMeasure>();

  /** Lo que se compra viene en bolsas o cajas; lo que se cuenta, no siempre. */
  readonly buying = input(false);

  /** En piezas, gramos o mililitros. */
  readonly quantity = model.required<number | null>();

  protected readonly measures = computed(() => measuresOf(this.supply()));
  protected readonly measure = linkedSignal<Measure>(() => {
    const start = startingMeasure(this.supply(), this.buying());
    return this.measures().find((measure) => measure.name === start.name) ?? start;
  });
  protected readonly amount = computed(() => {
    const quantity = this.quantity();
    return quantity === null ? null : Math.round((quantity / this.measure().size) * 100) / 100;
  });
  protected readonly total = computed(() => {
    const quantity = this.quantity();
    return quantity === null || this.measure().size === 1
      ? ''
      : `Son ${formatQuantity(quantity, this.supply().unit)}`;
  });

  protected write(amount: number | null): void {
    this.quantity.set(amount === null ? null : toBase(amount, this.measure()));
  }

  /** "2" y luego "Cajas" son 2 cajas. */
  protected choose(measure: Measure): void {
    const amount = this.amount();
    this.measure.set(measure);
    this.write(amount === null || measure.size > 1 ? amount : Math.floor(amount));
  }
}
