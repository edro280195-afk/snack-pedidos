import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Session } from '../session/session';
import { Action } from '../ui/action';
import { PasswordField } from '../ui/password-field';
import { PinPad } from '../ui/pin-pad';
import { ProblemNote } from '../ui/problem-note';

/**
 * Antes de un corte, de sacar dinero o de devolverlo: ¿quien tiene la tableta es quien entró? Pide su PIN, o su
 * contraseña si no tiene.
 */
@Component({
  selector: 'app-confirm-person',
  imports: [FormsModule, PasswordField, PinPad, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host,
    form {
      display: grid;
      gap: 18px;
    }

    :host {
      justify-items: center;
      text-align: center;
    }

    form {
      width: 100%;
      text-align: left;
    }

    p {
      font-size: 19px;
      font-weight: 700;
    }

    .button {
      min-height: 68px;
    }
  `,
  template: `
    <p>{{ session.person()?.name }}, {{ usesPin() ? 'pon tu PIN' : 'pon tu contraseña' }}</p>
    @if (usesPin()) {
      <app-pin-pad [disabled]="busy()" (completed)="confirm({ pin: $event })" />
    } @else {
      <form (ngSubmit)="confirm({ password: password() })">
        <app-password-field
          label="Contraseña"
          autocomplete="current-password"
          [(value)]="password"
        />
        <button type="submit" class="button button-primary" [disabled]="busy() || !password()">
          Continuar
        </button>
      </form>
    }
    <app-problem-note [message]="action.problem()" />
  `,
})
export class ConfirmPerson {
  /** Quien lo usa sigue guardando algo. */
  readonly saving = input(false);
  readonly confirmed = output();

  private readonly http = inject(HttpClient);
  protected readonly session = inject(Session);
  protected readonly action = new Action();
  protected readonly password = signal('');
  protected readonly busy = computed(() => this.action.busy() || this.saving());
  protected readonly usesPin = computed(
    () => (this.session.business()?.pinEnabled && this.session.person()?.hasPin) ?? false,
  );
  private readonly pad = viewChild(PinPad);

  protected async confirm(proof: { pin: string } | { password: string }): Promise<void> {
    const matches = await this.action.run(async () => {
      await firstValueFrom(this.http.post('/api/auth/confirm', proof));
    });
    this.pad()?.clear();
    this.password.set('');
    if (matches) {
      this.confirmed.emit();
    }
  }
}
