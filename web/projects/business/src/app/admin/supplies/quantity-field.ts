import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Measure, toBase } from '../../supplies/quantity';
import { readPrice } from '../menu/read-price';

/** Lo escrito y en qué medida: "2.5" y "Bolsas". */
export interface QuantityEntry {
  readonly text: string;
  readonly measure: string;
}

/** Nulo si falta el número o no se entiende. */
export function readEntry(entry: QuantityEntry, measures: readonly Measure[]): number | null {
  const amount = readPrice(entry.text);
  const measure = measures.find(({ name }) => name === entry.measure) ?? measures[0];
  return Number.isNaN(amount) || amount < 0 ? null : toBase(amount, measure);
}

/** Una cantidad guardada, en la medida más grande que la escribe corta: 2500 es "2.5 Kilos" y 150, "150 Gramos". */
export function entryOf(quantity: number | null, measures: readonly Measure[]): QuantityEntry {
  if (quantity === null) {
    return { text: '', measure: measures[0].name };
  }

  const smallest = measures[measures.length - 1];
  const measure =
    measures.find(({ size }) => quantity >= size && Number.isInteger((quantity / size) * 100)) ??
    smallest;
  return { text: String(quantity / measure.size), measure: measure.name };
}

/** Un número y su medida. */
@Component({
  selector: 'app-quantity-field',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(84px, 1fr) minmax(120px, 1.2fr);
      gap: 8px;
      align-items: center;
    }

    span {
      padding-left: 6px;
      font-weight: 500;
    }

    select {
      padding-right: 8px;
    }
  `,
  template: `
    <input
      class="input"
      inputmode="decimal"
      autocomplete="off"
      maxlength="10"
      placeholder="0"
      [attr.aria-label]="label()"
      [ngModel]="entry().text"
      (ngModelChange)="entry.set({ text: $event, measure: entry().measure })"
      [ngModelOptions]="{ standalone: true }"
    />
    @if (measures().length > 1) {
      <select
        class="input"
        [attr.aria-label]="label() + ', medida'"
        [ngModel]="entry().measure"
        (ngModelChange)="entry.set({ text: entry().text, measure: $event })"
        [ngModelOptions]="{ standalone: true }"
      >
        @for (measure of measures(); track measure.name) {
          <option [value]="measure.name">{{ measure.name }}</option>
        }
      </select>
    } @else {
      <span>{{ measures()[0].name }}</span>
    }
  `,
})
export class QuantityField {
  readonly label = input.required<string>();
  readonly measures = input.required<readonly Measure[]>();
  readonly entry = model.required<QuantityEntry>();
}
