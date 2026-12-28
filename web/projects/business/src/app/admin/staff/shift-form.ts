import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { WEEK } from 'shared';
import { Shift, ShiftPerson } from '../../api/types';
import { longDate, weekDates } from '../../schedules/dates';
import { TimeRange } from '../../schedules/time-range';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';

const URL = '/api/admin/shifts';

/** Un turno nuevo se anota en varios días a la vez. Uno que ya existe se cambia de día o de hora. */
@Component({
  selector: 'app-shift-form',
  imports: [ProblemNote, TimeRange],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', '../../supplies/chips.css'],
  styles: `
    .days {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 8px;
    }

    .days button {
      display: grid;
      place-content: center;
      min-height: 68px;
      padding: 0;
      text-align: center;
    }

    @media (max-width: 599px) {
      .days {
        grid-template-columns: repeat(4, 1fr);
      }
    }
  `,
  template: `
    <form (submit)="save($event)">
      @if (shift() === null) {
        <div class="field" role="group" aria-label="Quién">
          ¿Quién?
          <div class="chips">
            @for (person of people(); track person.id) {
              <button
                type="button"
                class="key"
                [attr.aria-pressed]="personId() === person.id"
                (click)="personId.set(person.id)"
              >
                {{ person.name }}
              </button>
            }
          </div>
        </div>
      }
      <div class="field" role="group" aria-label="Días">
        {{ shift() ? '¿Qué día?' : '¿Qué días?' }}
        <div class="chips days">
          @for (day of days(); track day.date) {
            <button
              type="button"
              class="key"
              [attr.aria-pressed]="chosen().includes(day.date)"
              [attr.aria-label]="day.label"
              (click)="toggle(day.date)"
            >
              {{ day.short }}<br />{{ day.number }}
            </button>
          }
        </div>
      </div>
      <app-time-range [(from)]="startsAt" [(to)]="endsAt" />
      <app-problem-note [message]="action.problem()" />
      @if (shift(); as saved) {
        <button
          type="button"
          class="button danger"
          [disabled]="action.busy()"
          (click)="remove(saved)"
        >
          Quitar turno
        </button>
      }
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
export class ShiftForm {
  /** El lunes de la semana que se está viendo. */
  readonly week = input.required<string>();
  readonly people = input.required<readonly ShiftPerson[]>();
  readonly shift = input<Shift | null>(null);

  /** Las horas del último turno anotado: lo más común es que se repitan. */
  readonly suggestion = input<Pick<Shift, 'startsAt' | 'endsAt'> | null>(null);

  /** El día que se tocó en la semana: entra ya elegido. */
  readonly day = input<string | null>(null);

  readonly saved = output();
  readonly finished = output();

  private readonly http = inject(HttpClient);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly personId = signal<string | null>(null);
  protected readonly chosen = linkedSignal<readonly string[]>(() => {
    const date = this.shift()?.date ?? this.day();
    return date ? [date] : [];
  });
  protected readonly startsAt = linkedSignal(
    () => (this.shift() ?? this.suggestion())?.startsAt ?? '',
  );
  protected readonly endsAt = linkedSignal(() => (this.shift() ?? this.suggestion())?.endsAt ?? '');
  protected readonly days = computed(() =>
    weekDates(this.week()).map((date, index) => ({
      date,
      label: longDate(date),
      short: WEEK[index].short,
      number: Number(date.slice(-2)),
    })),
  );
  protected readonly isComplete = computed(
    () =>
      (this.shift() !== null || this.personId() !== null) &&
      this.chosen().length > 0 &&
      this.startsAt() !== '' &&
      this.endsAt() !== '' &&
      this.startsAt() !== this.endsAt(),
  );

  protected toggle(date: string): void {
    this.chosen.update((dates) => {
      if (this.shift()) {
        return [date];
      }

      return dates.includes(date) ? dates.filter((other) => other !== date) : [...dates, date];
    });
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const shift = this.shift();
    const hours = { startsAt: this.startsAt(), endsAt: this.endsAt() };
    const done = await this.action.run(async () => {
      await firstValueFrom(
        shift
          ? this.http.put(`${URL}/${shift.id}`, { date: this.chosen()[0], ...hours })
          : this.http.post(URL, {
              staffMemberId: this.personId(),
              dates: this.chosen(),
              ...hours,
            }),
      );
    });
    if (done) {
      this.close('Turno guardado');
    }
  }

  protected async remove(shift: Shift): Promise<void> {
    const done = await this.action.run(async () => {
      await firstValueFrom(this.http.delete(`${URL}/${shift.id}`));
    });
    if (done) {
      this.close('Turno quitado');
    }
  }

  private close(notice: string): void {
    this.notices.show(notice);
    this.saved.emit();
    this.finished.emit();
  }
}
