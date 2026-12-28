import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { describeLength } from 'shared';
import { PickedValue } from './picked-value';

/** Dos horas y cuánto hay entre ellas. Usa el selector de hora del propio aparato. */
@Component({
  selector: 'app-time-range',
  imports: [PickedValue],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 12px;
    }

    .input {
      min-width: 0;
    }

    p {
      grid-column: 1 / -1;
      min-height: 26px;
      color: var(--gris);
    }

    @media (max-width: 479px) {
      .input {
        padding: 0 8px;
        font-size: 17px;
      }
    }
  `,
  template: `
    <label class="field">
      {{ fromLabel() }}
      <input class="input" type="time" [required]="true" [(appPicked)]="from" />
    </label>
    <label class="field">
      {{ toLabel() }}
      <input class="input" type="time" [required]="!optionalEnd()" [(appPicked)]="to" />
    </label>
    <p aria-live="polite">{{ length() }}</p>
  `,
})
export class TimeRange {
  readonly from = model.required<string>();
  readonly to = model.required<string>();
  readonly fromLabel = input('Entra');
  readonly toLabel = input('Sale');

  /** Se puede dejar sin la segunda hora. */
  readonly optionalEnd = input(false);

  /** La misma hora quiere decir 24 horas. */
  readonly allDay = input(false);

  protected readonly length = computed(() => {
    const [from, to] = [this.from(), this.to()];
    if (!from || !to) {
      return '';
    }

    return from === to && !this.allDay() ? 'Elige dos horas distintas' : describeLength(from, to);
  });
}
