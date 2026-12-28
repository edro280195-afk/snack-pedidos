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
      margin-bottom: 8px;
      font: 700 18px/1.3 var(--font-text);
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
      gap: 11px 9px;
    }

    /* Lo que se elige siempre reparte el renglón: son los botones que más se tocan. */
    .choice {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(82px, 1fr));
    }

    button {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-width: 72px;
      min-height: 56px;
      padding: 3px 13px;
      border-radius: var(--radius-m);
      font-weight: 700;
      line-height: 1.15;
    }

    b {
      font-size: 16px;
      font-weight: 500;
    }
  `,
  template: `
    @for (group of groups(); track group.id) {
      <section>
        <h3>
          {{ group.name }}
          <small>{{ hint(group) }}</small>
        </h3>
        <div [class.choice]="group.kind === 'choice'">
          @for (option of group.options; track option.id) {
            <button
              type="button"
              class="key"
              [attr.aria-pressed]="chosen().includes(option.id)"
              [disabled]="isFull(group, chosen()) && !chosen().includes(option.id)"
              (click)="toggle(group, option.id)"
            >
              {{ label({ name: option.name, kind: group.kind }) }}
              @if (option.priceDelta > 0) {
                <b>+{{ money(option.priceDelta) }}</b>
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
