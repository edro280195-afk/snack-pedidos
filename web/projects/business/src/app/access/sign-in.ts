import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { BusinessOption } from '../api/types';
import { Session } from '../session/session';
import { startPath } from '../session/start-path';
import { Action } from '../ui/action';
import { PasswordField } from '../ui/password-field';
import { ProblemNote } from '../ui/problem-note';
import { WelcomeLayout } from '../ui/welcome-layout';

@Component({
  selector: 'app-sign-in',
  imports: [FormsModule, RouterLink, PasswordField, ProblemNote, WelcomeLayout],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './access.css',
  templateUrl: './sign-in.html',
})
export class SignIn {
  /** Viene en la dirección (?para=administrar) cuando alguien que entró con PIN necesita su contraseña. */
  readonly para = input<string>();

  private readonly router = inject(Router);
  protected readonly session = inject(Session);
  protected readonly action = new Action();
  protected readonly username = signal('');
  protected readonly password = signal('');
  protected readonly remember = signal(true);
  protected readonly businesses = signal<readonly BusinessOption[]>([]);

  protected async signIn(): Promise<void> {
    await this.action.run(async () => {
      this.businesses.set(
        await this.session.signIn(this.username(), this.password(), this.remember()),
      );
      if (this.businesses().length === 0) {
        await this.enter();
      }
    });
  }

  protected async choose(business: BusinessOption): Promise<void> {
    await this.action.run(async () => {
      await this.session.chooseBusiness(business.id);
      await this.enter();
    });
  }

  private async enter(): Promise<void> {
    const start = startPath(this.session.me());
    await this.router.navigateByUrl(
      start === '/' && this.para() === 'administrar' ? '/administrar' : start,
    );
  }
}
