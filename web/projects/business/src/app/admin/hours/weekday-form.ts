import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ClockRange, Icon, WEEK } from 'shared';
import { WeekdayHours } from '../../api/types';
import { TimeRange } from '../../schedules/time-range';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { rangesOf } from './hours-texts';

/** Partir el día en más de tres horarios ya no es de una tienda. */
const MAX_RANGES = 3;
const NEW_RANGE: ClockRange = { opensAt: '', closesAt: '' };

/** El horario de un día, que de paso se puede poner igual en otros. */
@Component({
  selector: 'app-weekday-form',
  imports: [Icon, ProblemNote, TimeRange],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', '../../supplies/chips.css'],
  template: `
    <form (submit)="save($event)">
      <label class="check key">
        <input type="checkbox" name="opens" [checked]="ranges().length > 0" (change)="toggle()" />
        Abrimos este día
      </label>
      @for (range of ranges(); track $index) {
        <div>
          <app-time-range
            fromLabel="Abre"
            toLabel="Cierra"
            [allDay]="true"
            [from]="range.opensAt"
            [to]="range.closesAt"
            (fromChange)="change($index, { opensAt: $event })"
            (toChange)="change($index, { closesAt: $event })"
          />
          @if (ranges().length > 1) {
            <button type="button" class="button danger" (click)="remove($index)">
              Quitar este horario
            </button>
          }
        </div>
      }
      @if (ranges().length > 0 && ranges().length < maxRanges) {
        <button type="button" class="button" (click)="add()">
          <al-icon name="plus" [size]="20" /> Agregar otro horario
        </button>
      }
      <div class="field" role="group" aria-label="Poner igual en otros días">
        ¿Igual en otros días?
        <div class="chips">
          @for (day of others(); track day.number) {
            <button
              type="button"
              class="key"
              [attr.aria-pressed]="also().includes(day.number)"
              [attr.aria-label]="day.name"
              (click)="toggleDay(day.number)"
            >
              {{ day.short }}
            </button>
          }
        </div>
      </div>
      <app-problem-note [message]="action.problem()" />
      <div class="sheet-foot">
        <button
          type="submit"
          class="button button-primary"
          [disabled]="action.busy() || !isComplete()"
        >
          Guardar
        </button>
      </div>
    </form>
  `,
})
export class WeekdayForm {
  readonly week = input.required<readonly WeekdayHours[]>();
  readonly weekday = input.required<number>();
  readonly saved = output();

  private readonly http = inject(HttpClient);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly maxRanges = MAX_RANGES;
  protected readonly ranges = linkedSignal(() => rangesOf(this.week(), this.weekday()));
  protected readonly also = linkedSignal<readonly number[]>(() => {
    this.weekday();
    return [];
  });
  protected readonly others = computed(() => WEEK.filter((day) => day.number !== this.weekday()));
  protected readonly isComplete = computed(() =>
    this.ranges().every((range) => range.opensAt !== '' && range.closesAt !== ''),
  );

  protected toggle(): void {
    this.ranges.update((ranges) => (ranges.length > 0 ? [] : [NEW_RANGE]));
  }

  protected add(): void {
    this.ranges.update((ranges) => [...ranges, NEW_RANGE]);
  }

  protected remove(index: number): void {
    this.ranges.update((ranges) => ranges.filter((_, position) => position !== index));
  }

  protected change(index: number, changes: Partial<ClockRange>): void {
    this.ranges.update((ranges) =>
      ranges.map((range, position) => (position === index ? { ...range, ...changes } : range)),
    );
  }

  protected toggleDay(day: number): void {
    this.also.update((days) =>
      days.includes(day) ? days.filter((other) => other !== day) : [...days, day],
    );
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const days = [this.weekday(), ...this.also()];
    const week = [
      ...this.week().filter((hours) => !days.includes(hours.weekday)),
      ...days.flatMap((weekday) => this.ranges().map((range) => ({ weekday, ...range }))),
    ];
    const done = await this.action.run(async () => {
      await firstValueFrom(this.http.put('/api/admin/hours/week', { week }));
    });
    if (done) {
      this.notices.show('Horario guardado');
      this.saved.emit();
    }
  }
}
