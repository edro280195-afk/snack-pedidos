import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from 'shared';

/** Error junto a lo que se acaba de intentar. */
@Component({
  selector: 'app-problem-note',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'alert' },
  styles: `
    /* Sin mensaje no deja un hueco donde lo pongan. */
    :host(:empty) {
      display: none;
    }

    p {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 16px;
      border-radius: var(--radius-m);
      background: var(--rojo);
      color: var(--blanco);
      font-weight: 700;
      text-align: left;
    }
  `,
  template: `
    @if (message()) {
      <p><al-icon name="warning" [size]="22" /> {{ message() }}</p>
    }
  `,
})
export class ProblemNote {
  readonly message = input.required<string | null>();
}
