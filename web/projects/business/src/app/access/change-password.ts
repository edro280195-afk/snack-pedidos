import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Session } from '../session/session';
import { startPath } from '../session/start-path';
import { Action } from '../ui/action';
import { PasswordField } from '../ui/password-field';
import { ProblemNote } from '../ui/problem-note';
import { WelcomeLayout } from '../ui/welcome-layout';

/** Primer ingreso: la contraseña temporal solo sirve para crear la definitiva. */
@Component({
  selector: 'app-change-password',
  imports: [FormsModule, PasswordField, ProblemNote, WelcomeLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './access.css',
  template: `
    <app-welcome-layout>
      <h1>Crea tu contraseña</h1>
      <p class="soft">La que te dieron era temporal.</p>
      <form (ngSubmit)="save()">
        @if (!remembered) {
          <app-password-field
            label="Contraseña temporal"
            autocomplete="current-password"
            [(value)]="current"
          />
        }
        <app-password-field
          label="Contraseña nueva"
          hint="8 letras, números o signos, o más."
          autocomplete="new-password"
          [(value)]="next"
        />
        <app-problem-note [message]="action.problem()" />
        <button
          type="submit"
          class="button button-primary wide"
          [disabled]="action.busy() || !current() || !next()"
        >
          Guardar
        </button>
      </form>
      <nav class="links">
        <button type="button" class="button button-small" (click)="leave()">Salir</button>
      </nav>
    </app-welcome-layout>
  `,
})
export class ChangePassword {
  private readonly session = inject(Session);
  private readonly router = inject(Router);

  /** Quien acaba de entrar ya la escribió: no se le pide otra vez. */
  protected readonly remembered = this.session.takeTemporaryPassword();
  protected readonly action = new Action();
  protected readonly current = signal(this.remembered ?? '');
  protected readonly next = signal('');

  protected async save(): Promise<void> {
    await this.action.run(async () => {
      await this.session.changePassword(this.current(), this.next());
      await this.router.navigateByUrl(startPath(this.session.me()));
    });
  }

  protected async leave(): Promise<void> {
    await this.action.run(() => this.session.signOut());
  }
}
