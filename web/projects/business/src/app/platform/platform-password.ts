import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Action } from '../ui/action';
import { Notices } from '../ui/notices';
import { PasswordField } from '../ui/password-field';
import { ProblemNote } from '../ui/problem-note';
import { WelcomeLayout } from '../ui/welcome-layout';
import { PLATFORM_SIGN_IN, PlatformSession } from './platform-session';

/** Obligatoria la primera vez, y cuando se quiera cambiar. */
@Component({
  selector: 'app-platform-password',
  imports: [FormsModule, PasswordField, ProblemNote, WelcomeLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../access/access.css',
  template: `
    <app-welcome-layout>
      <h1>Cambia tu contraseña</h1>
      @if (isTemporary()) {
        <p class="soft">La que tienes es temporal.</p>
      }
      <form (ngSubmit)="save()">
        <app-password-field
          label="Contraseña actual"
          autocomplete="current-password"
          [(value)]="current"
        />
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
        <button type="button" class="button button-small" (click)="leave()">
          {{ isTemporary() ? 'Salir' : 'Volver' }}
        </button>
      </nav>
    </app-welcome-layout>
  `,
})
export class PlatformPassword {
  private readonly session = inject(PlatformSession);
  private readonly router = inject(Router);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly current = signal('');
  protected readonly next = signal('');
  protected readonly isTemporary = (): boolean => this.session.me()?.mustChangePassword === true;

  protected async save(): Promise<void> {
    await this.action.run(async () => {
      await this.session.changePassword(this.current(), this.next());
      await this.router.navigateByUrl('/plataforma');
      this.notices.show('Contraseña guardada');
    });
  }

  protected async leave(): Promise<void> {
    await this.action.run(async () => {
      if (this.isTemporary()) {
        await this.session.signOut();
        await this.router.navigateByUrl(PLATFORM_SIGN_IN);
      } else {
        await this.router.navigateByUrl('/plataforma');
      }
    });
  }
}
