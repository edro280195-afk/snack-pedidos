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
import { AttendanceEntry, ShiftPerson } from '../../api/types';
import { clockIn } from '../../schedules/dates';
import { PickedValue } from '../../schedules/picked-value';
import { TimeRange } from '../../schedules/time-range';
import { Session } from '../../session/session';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';

const URL = '/api/admin/attendance';

/** El dueño corrige una asistencia o agrega la que alguien olvidó. Siempre queda quién y qué decía antes. */
@Component({
  selector: 'app-attendance-form',
  imports: [ProblemNote, PickedValue, TimeRange],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', '../../supplies/chips.css'],
  template: `
    <form (submit)="save($event)">
      @if (entry() === null) {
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
      <label class="field">
        Día en que entró
        <input class="input" type="date" required [max]="today()" [(appPicked)]="date" />
      </label>
      <app-time-range
        fromLabel="Entró"
        toLabel="Salió"
        [optionalEnd]="isWorking()"
        [(from)]="checkIn"
        [(to)]="checkOut"
      />
      @if (isWorking() && !checkOut()) {
        <p class="soft">Deja la salida vacía si sigue trabajando.</p>
      }
      <app-problem-note [message]="action.problem()" />
      @if (entry(); as saved) {
        @if (confirmingRemoval()) {
          <p>Sus horas dejan de contar, pero aquí queda anotada.</p>
          <button type="button" class="button" [disabled]="action.busy()" (click)="remove(saved)">
            Sí, quitar
          </button>
        } @else {
          <button type="button" class="button danger" (click)="confirmingRemoval.set(true)">
            Quitar esta asistencia
          </button>
        }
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
export class AttendanceForm {
  readonly today = input.required<string>();
  readonly people = input.required<readonly ShiftPerson[]>();
  readonly entry = input<AttendanceEntry | null>(null);
  readonly saved = output();

  private readonly http = inject(HttpClient);
  private readonly notices = inject(Notices);
  private readonly timezone = inject(Session).business()?.timezone ?? 'UTC';
  protected readonly action = new Action();
  protected readonly confirmingRemoval = signal(false);
  protected readonly personId = signal<string | null>(null);
  protected readonly date = linkedSignal(() => this.entry()?.date ?? this.today());
  protected readonly checkIn = linkedSignal(() => this.clockOf(this.entry()?.checkInAt));
  protected readonly checkOut = linkedSignal(() => this.clockOf(this.entry()?.checkOutAt));
  protected readonly isWorking = computed(() => this.entry()?.state === 'working');
  protected readonly isComplete = computed(
    () =>
      (this.entry() !== null || this.personId() !== null) &&
      this.date() !== '' &&
      this.checkIn() !== '' &&
      (this.checkOut() !== '' || this.isWorking()) &&
      this.checkIn() !== this.checkOut(),
  );

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const entry = this.entry();
    const body = {
      date: this.date(),
      checkIn: this.checkIn(),
      checkOut: this.checkOut() || null,
    };
    const done = await this.action.run(async () => {
      await firstValueFrom(
        entry
          ? this.http.put(`${URL}/${entry.id}`, body)
          : this.http.post(URL, { staffMemberId: this.personId(), ...body }),
      );
    });
    if (done) {
      this.close(entry ? 'Asistencia corregida' : 'Asistencia agregada');
    }
  }

  protected async remove(entry: AttendanceEntry): Promise<void> {
    const done = await this.action.run(async () => {
      await firstValueFrom(this.http.delete(`${URL}/${entry.id}`));
    });
    if (done) {
      this.close('Asistencia quitada');
    }
  }

  private clockOf(at: string | null | undefined): string {
    return at ? clockIn(this.timezone, at) : '';
  }

  private close(notice: string): void {
    this.notices.show(notice);
    this.saved.emit();
  }
}
