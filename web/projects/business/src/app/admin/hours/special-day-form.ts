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
import { SpecialDay } from '../../api/types';
import { PickedValue } from '../../schedules/picked-value';
import { TimeRange } from '../../schedules/time-range';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';

const URL = '/api/admin/hours/special-days';

/** Un día festivo, un evento o unas vacaciones: ese día no se abre, o se abre a otra hora. */
@Component({
  selector: 'app-special-day-form',
  imports: [ProblemNote, PickedValue, TimeRange],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  template: `
    <form (submit)="save($event)">
      @if (day() === null) {
        <label class="field">
          ¿Qué día?
          <input class="input" type="date" required [min]="today()" [(appPicked)]="date" />
        </label>
      }
      <fieldset>
        <legend>Ese día</legend>
        <label class="option key">
          <input type="radio" name="opens" [checked]="!opens()" (change)="opens.set(false)" />
          <strong>No abrimos</strong>
        </label>
        <label class="option key">
          <input type="radio" name="opens" [checked]="opens()" (change)="opens.set(true)" />
          <strong>Otro horario</strong>
        </label>
      </fieldset>
      @if (opens()) {
        <app-time-range
          fromLabel="Abre"
          toLabel="Cierra"
          [allDay]="true"
          [(from)]="opensAt"
          [(to)]="closesAt"
        />
      }
      <app-problem-note [message]="action.problem()" />
      @if (day() !== null) {
        <button type="button" class="button danger" [disabled]="action.busy()" (click)="remove()">
          Volver al horario normal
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
export class SpecialDayForm {
  readonly today = input.required<string>();
  readonly day = input<SpecialDay | null>(null);
  readonly saved = output();

  private readonly http = inject(HttpClient);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly date = linkedSignal(() => this.day()?.date ?? '');
  protected readonly opens = linkedSignal(() => (this.day()?.opensAt ?? null) !== null);
  protected readonly opensAt = linkedSignal(() => this.day()?.opensAt ?? '');
  protected readonly closesAt = linkedSignal(() => this.day()?.closesAt ?? '');
  protected readonly isComplete = computed(
    () =>
      this.date() !== '' && (!this.opens() || (this.opensAt() !== '' && this.closesAt() !== '')),
  );

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const hours = this.opens()
      ? { opensAt: this.opensAt(), closesAt: this.closesAt() }
      : { opensAt: null, closesAt: null };
    const done = await this.action.run(async () => {
      await firstValueFrom(this.http.put(`${URL}/${this.date()}`, hours));
    });
    if (done) {
      this.close('Día especial guardado');
    }
  }

  protected async remove(): Promise<void> {
    const done = await this.action.run(async () => {
      await firstValueFrom(this.http.delete(`${URL}/${this.date()}`));
    });
    if (done) {
      this.close('Ese día vuelve a su horario normal');
    }
  }

  private close(notice: string): void {
    this.notices.show(notice);
    this.saved.emit();
  }
}
