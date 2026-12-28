import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Icon, Sheet } from 'shared';
import { Session } from '../session/session';
import { Action } from '../ui/action';
import { Notices } from '../ui/notices';
import { BackLink, PageHeader } from '../ui/page-header';
import { PasswordField } from '../ui/password-field';
import { PinSetup } from '../ui/pin-setup';
import { ProblemNote } from '../ui/problem-note';

@Component({
  selector: 'app-account',
  imports: [FormsModule, Icon, PageHeader, PasswordField, PinSetup, ProblemNote, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './account.css',
  templateUrl: './account.html',
})
export class Account {
  private readonly http = inject(HttpClient);
  private readonly notices = inject(Notices);
  protected readonly back: BackLink = { path: '/', name: 'Inicio' };
  protected readonly session = inject(Session);
  protected readonly pinAction = new Action();
  protected readonly passwordAction = new Action();
  protected readonly open = signal<'pin' | 'password' | null>(null);
  protected readonly current = signal('');
  protected readonly next = signal('');

  protected show(sheet: 'pin' | 'password'): void {
    this.current.set('');
    this.next.set('');
    this.pinAction.problem.set(null);
    this.passwordAction.problem.set(null);
    this.open.set(sheet);
  }

  protected async savePin(pin: string): Promise<void> {
    await this.pinAction.run(async () => {
      await firstValueFrom(this.http.put('/api/auth/my-pin', { pin }));
      await this.session.refresh();
      this.open.set(null);
      this.notices.show('Tu PIN quedó listo');
    });
  }

  protected async savePassword(): Promise<void> {
    await this.passwordAction.run(async () => {
      await this.session.changePassword(this.current(), this.next());
      this.open.set(null);
      this.notices.show('Contraseña guardada');
    });
  }
}
