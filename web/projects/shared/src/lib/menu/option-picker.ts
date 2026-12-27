import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { formatMoney } from '../format/format';
import { optionLabel } from '../sales/order-rules';
import { OptionGroup } from '../sales/state';
import { isFull, toggleOption } from './option-choice';

/** Las opciones de un producto: tamaño, extras y lo que se le quita. */
@Component({
  selector: 'al-option-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      gap: 20px;
    }

    h3 {
      margin-bottom: 10px;
      font: 700 19px/1.3 var(--font-text);
    }

    small {
      margin-left: 6px;
      color: var(--gris);
      font-size: 16px;
      font-weight: 500;
    }

    div {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }

    button {
      min-height: 56px;
      padding: 0 18px;
      border-radius: var(--radius-m);
      background: var(--blanco);
      box-shadow: inset 0 0 0 2px var(--linea);
      font-weight: 700;
    }

    .chosen {
      background: var(--tinta);
      box-shadow: none;
      color: var(--blanco);
    }

    button:disabled {
      opacity: 0.45;
    }
  `,
  template: `
    @for (group of groups(); track group.id) {
      <section>
        <h3>
          {{ group.name }}
          <small>{{ hint(group) }}</small>
        </h3>
        <div>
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
  `,
})
export class OptionPicker {
  readonly groups = input.required<readonly OptionGroup[]>();
  readonly chosen = model.required<readonly string[]>();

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
