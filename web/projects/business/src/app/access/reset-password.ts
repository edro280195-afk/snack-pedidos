import { Location } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Action } from '../ui/action';
import { Notices } from '../ui/notices';
import { PasswordField } from '../ui/password-field';
import { ProblemNote } from '../ui/problem-note';
import { WelcomeLayout } from '../ui/welcome-layout';

/** Enlace de un solo uso para el dueño. El secreto viene después de #, que no viaja a ningún servidor. */
@Component({
  selector: 'app-reset-password',
  imports: [FormsModule, RouterLink, PasswordField, ProblemNote, WelcomeLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './access.css',
  template: `
    <app-welcome-layout>
      <h1>Crea tu contraseña</h1>
      @if (token) {
        <form (ngSubmit)="save()">
          <app-password-field
            label="Contraseña nueva"
            hint="8 letras, números o signos, o más."
            autocomplete="new-password"
            [(value)]="password"
          />
          <app-problem-note [message]="action.problem()" />
          <button
            type="submit"
            class="button button-primary wide"
            [disabled]="action.busy() || !password()"
          >
            Guardar
          </button>
        </form>
      } @else {
        <p>A este enlace le falta una parte. Ábrelo completo.</p>
      }
      <nav class="links"><a class="button" routerLink="/entrar">Ir a entrar</a></nav>
    </app-welcome-layout>
  `,
})
export class ResetPassword {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly notices = inject(Notices);
  protected readonly token = inject(ActivatedRoute).snapshot.fragment;
  protected readonly action = new Action();
  protected readonly password = signal('');

  constructor() {
    // Que el secreto no se quede a la vista ni en el historial.
    inject(Location).replaceState('/restablecer');
  }

  protected async save(): Promise<void> {
    await this.action.run(async () => {
      await firstValueFrom(
        this.http.post('/api/auth/reset-password', {
          token: this.token,
          newPassword: this.password(),
        }),
      );
      this.notices.show('Contraseña guardada. Ya puedes entrar.');
      await this.router.navigateByUrl('/entrar');
    });
  }
}
