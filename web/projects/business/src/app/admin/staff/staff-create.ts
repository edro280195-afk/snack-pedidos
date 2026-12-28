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
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { StaffRole } from '../../api/types';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { suggestUsername } from '../suggest-username';
import { TemporaryPassword } from '../temporary-password';
import { RolePicker } from './role-picker';

@Component({
  selector: 'app-staff-create',
  imports: [FormsModule, ProblemNote, RolePicker, TemporaryPassword],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  template: `
    @if (temporary(); as password) {
      <app-temporary-password
        [username]="username()"
        [password]="password"
        (done)="finished.emit()"
      />
    } @else {
      <form (ngSubmit)="save()">
        <label class="field">
          Nombre
          <input
            class="input"
            name="name"
            autocomplete="off"
            maxlength="40"
            required
            [(ngModel)]="name"
          />
        </label>
        <app-role-picker [(role)]="role" />
        @if (role() === 'cashier') {
          <label class="check key">
            <input type="checkbox" name="canRunSalesDay" [(ngModel)]="canRunSalesDay" />
            Puede abrir caja y hacer el corte
          </label>
        }
        <fieldset>
          <legend>¿Cómo va a entrar?</legend>
          <label class="option key">
            <input
              type="radio"
              name="entry"
              [checked]="entry() === 'pin'"
              (change)="entry.set('pin')"
            />
            <strong>Con PIN</strong>
            En tus tabletas
          </label>
          <label class="option key">
            <input
              type="radio"
              name="entry"
              [checked]="entry() === 'user'"
              (change)="entry.set('user')"
            />
            <strong>Con usuario</strong>
            Desde cualquier lugar
          </label>
        </fieldset>
        @if (entry() === 'pin') {
          <label class="field">
            PIN de 4 números
            <input
              class="input"
              name="pin"
              inputmode="numeric"
              autocomplete="off"
              maxlength="4"
              pattern="[0-9]{4}"
              required
              [(ngModel)]="pin"
            />
          </label>
        } @else {
          <label class="field">
            Usuario
            <input
              class="input"
              name="username"
              autocomplete="off"
              autocapitalize="none"
              spellcheck="false"
              maxlength="40"
              required
              [(ngModel)]="username"
            />
          </label>
        }
        <app-problem-note [message]="action.problem()" />
        <div class="sheet-foot">
          <button
            type="submit"
            class="button button-primary"
            [disabled]="action.busy() || !isComplete()"
          >
            Agregar
          </button>
        </div>
      </form>
    }
  `,
})
export class StaffCreate {
  readonly slug = input.required<string>();
  readonly saved = output();
  readonly finished = output();

  private readonly http = inject(HttpClient);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly name = signal('');
  protected readonly role = signal<StaffRole>('cashier');
  protected readonly canRunSalesDay = signal(false);
  protected readonly entry = signal<'pin' | 'user'>('pin');
  protected readonly pin = signal('');
  protected readonly username = linkedSignal(() => suggestUsername(this.name(), this.slug()));
  protected readonly temporary = signal<string | null>(null);
  protected readonly isComplete = computed(
    () =>
      this.name().trim().length > 1 &&
      (this.entry() === 'pin' ? this.pin().length === 4 : this.username().length > 2),
  );

  protected async save(): Promise<void> {
    await this.action.run(async () => {
      const { temporaryPassword } = await firstValueFrom(
        this.http.post<{ temporaryPassword: string | null }>('/api/admin/staff', {
          name: this.name(),
          role: this.role(),
          username: this.entry() === 'user' ? this.username() : null,
          pin: this.entry() === 'pin' ? this.pin() : null,
          canRunSalesDay: this.role() === 'cashier' && this.canRunSalesDay(),
        }),
      );
      this.saved.emit();
      if (temporaryPassword) {
        this.temporary.set(temporaryPassword);
      } else {
        this.notices.show(`${this.name().trim()} ya puede entrar`);
        this.finished.emit();
      }
    });
  }
}
