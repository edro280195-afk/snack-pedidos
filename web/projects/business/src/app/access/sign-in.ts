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
  /** A dónde iba el dueño que entró con PIN y necesita su contraseña: ?para=/administrar/personal. */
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
    const me = this.session.me();
    const wanted = me.person?.mustChangePassword ? undefined : this.para();
    await this.router.navigateByUrl(wanted ?? startPath(me));
  }
}
