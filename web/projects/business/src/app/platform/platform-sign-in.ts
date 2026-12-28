import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Action } from '../ui/action';
import { PasswordField } from '../ui/password-field';
import { ProblemNote } from '../ui/problem-note';
import { WelcomeLayout } from '../ui/welcome-layout';
import { PlatformSession } from './platform-session';

@Component({
  selector: 'app-platform-sign-in',
  imports: [FormsModule, PasswordField, ProblemNote, RouterLink, WelcomeLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../access/access.css',
  template: `
    <app-welcome-layout>
      <h1>Panel de plataforma</h1>
      <p class="soft">Para quien administra Antojo Listo.</p>
      <form (ngSubmit)="signIn()">
        <label class="field">
          Usuario
          <input
            class="input"
            name="username"
            autocomplete="username"
            autocapitalize="none"
            spellcheck="false"
            maxlength="60"
            required
            [(ngModel)]="username"
          />
        </label>
        <app-password-field
          label="Contraseña"
          autocomplete="current-password"
          [(value)]="password"
        />
        <app-problem-note [message]="action.problem()" />
        <button
          type="submit"
          class="button button-primary wide"
          [disabled]="action.busy() || !username() || !password()"
        >
          {{ action.busy() ? 'Entrando…' : 'Entrar' }}
        </button>
      </form>
      <nav class="links"><a class="button" routerLink="/entrar">Entrar a mi negocio</a></nav>
    </app-welcome-layout>
  `,
})
export class PlatformSignIn {
  private readonly session = inject(PlatformSession);
  private readonly router = inject(Router);
  protected readonly action = new Action();
  protected readonly username = signal('');
  protected readonly password = signal('');

  protected async signIn(): Promise<void> {
    await this.action.run(async () => {
      await this.session.signIn(this.username(), this.password());
      await this.router.navigateByUrl('/plataforma');
    });
  }
}
