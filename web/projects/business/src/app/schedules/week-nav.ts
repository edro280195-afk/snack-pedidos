import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Pager } from '../ui/pager';
import { addDays, weekName } from './dates';

/** Para pasar de una semana a otra. */
@Component({
  selector: 'app-week-nav',
  imports: [Pager],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .button {
      min-height: 48px;
      margin: 6px 0;
      padding: 0 16px;
    }
  `,
  template: `
    <app-pager label="Semanas" [heading]="name()" (moved)="chosen.emit(move($event * 7))">
      @if (isCurrent()) {
        <p>Esta semana</p>
      } @else {
        <button type="button" class="button" (click)="chosen.emit(null)">Ir a esta semana</button>
      }
    </app-pager>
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
