import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Icon } from 'shared';
import { addDays, weekName } from './dates';

/** Para pasar de una semana a otra. */
@Component({
  selector: 'app-week-nav',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    nav {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 10px;
      margin-bottom: 16px;
    }

    div {
      flex: 1 1 200px;
    }

    h2 {
      font-size: 28px;
    }

    @media (max-width: 599px) {
      .button {
        flex: 1;
        padding: 0 12px;
      }
    }
  `,
  template: `
    <nav aria-label="Semanas">
      <div aria-live="polite">
        <h2>{{ name() }}</h2>
        @if (isCurrent()) {
          <p>Esta semana</p>
        } @else {
          <button type="button" class="link" (click)="chosen.emit(null)">Ir a esta semana</button>
        }
      </div>
      <button type="button" class="button" (click)="chosen.emit(move(-7))">
        <al-icon name="back" [size]="20" /> Anterior
      </button>
      <button type="button" class="button" (click)="chosen.emit(move(7))">
        Siguiente <al-icon name="next" [size]="20" />
      </button>
    </nav>
  `,
})
export class WeekNav {
  /** El lunes. */
  readonly week = input.required<string>();
  readonly today = input.required<string>();

  /** El lunes que se quiere ver. Vacío es la semana actual. */
  readonly chosen = output<string | null>();

  protected readonly name = computed(() => weekName(this.week()));
  protected readonly isCurrent = computed(
    () => this.week() <= this.today() && this.today() < this.move(7),
  );

  protected move(days: number): string {
    return addDays(this.week(), days);
  }
}
