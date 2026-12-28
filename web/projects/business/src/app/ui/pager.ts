import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Icon } from 'shared';

/** Para pasar de un día, una semana o un mes a otro: una flecha de cada lado y en medio lo que se ve. */
@Component({
  selector: 'app-pager',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    nav {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      gap: 14px;
      align-items: center;
      margin-bottom: 18px;
    }

    .button {
      justify-self: start;
    }

    .button:last-child {
      justify-self: end;
    }

    div {
      text-align: center;
    }

    h2 {
      font-size: 28px;
      line-height: 1.15;
    }

    @media (max-width: 599px) {
      nav {
        grid-template-columns: auto 1fr auto;
        gap: 10px;
      }

      h2 {
        font-size: 23px;
      }

      .button {
        width: 56px;
        padding: 0;
      }
    }
  `,
  template: `
    <nav [attr.aria-label]="label()">
      <button type="button" class="button" [disabled]="!hasPrevious()" (click)="moved.emit(-1)">
        <al-icon name="back" [size]="22" /> <span class="phone-hidden">{{ previousName() }}</span>
      </button>
      <div>
        <h2 aria-live="polite">{{ heading() }}</h2>
        <ng-content />
      </div>
      <button type="button" class="button" [disabled]="!hasNext()" (click)="moved.emit(1)">
        <span class="phone-hidden">{{ nextName() }}</span> <al-icon name="next" [size]="22" />
      </button>
    </nav>
  `,
})
export class Pager {
  /** Qué se recorre: "Semanas", "Meses"… */
  readonly label = input.required<string>();
  readonly heading = input.required<string>();
  readonly hasPrevious = input(true);
  readonly hasNext = input(true);
  readonly previousName = input('Anterior');
  readonly nextName = input('Siguiente');

  /** −1 al de antes, 1 al que sigue. */
  readonly moved = output<1 | -1>();
}
