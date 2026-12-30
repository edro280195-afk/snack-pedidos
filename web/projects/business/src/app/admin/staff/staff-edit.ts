import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Icon } from 'shared';
import { StaffListItem } from '../../api/types';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { PinSetup } from '../../ui/pin-setup';
import { ProblemNote } from '../../ui/problem-note';
import { suggestUsername } from '../suggest-username';
import { TemporaryPassword } from '../temporary-password';
import { RolePicker } from './role-picker';
import { StaffChanges } from './staff-changes';

@Component({
  selector: 'app-staff-edit',
  imports: [FormsModule, Icon, PinSetup, ProblemNote, RolePicker, StaffChanges, TemporaryPassword],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  templateUrl: './staff-edit.html',
})
export class StaffEdit {
  readonly person = input.required<StaffListItem>();
  readonly slug = input.required<string>();
  readonly saved = output();
  readonly finished = output();

  private readonly http = inject(HttpClient);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly view = signal<'data' | 'pin' | 'user' | 'changes'>('data');
  protected readonly name = linkedSignal(() => this.person().name);
  protected readonly role = linkedSignal(() => this.person().role);
  protected readonly active = linkedSignal(() => this.person().active);
  protected readonly canRunSalesDay = linkedSignal(() => this.person().canRunSalesDay);
  protected readonly username = linkedSignal(() =>
    suggestUsername(this.person().name, this.slug()),
  );
  protected readonly temporary = signal<string | null>(null);

  protected show(view: 'data' | 'pin' | 'user' | 'changes'): void {
    this.action.problem.set(null);
    this.view.set(view);
  }

  protected save(): Promise<void> {
    return this.finish('Guardado', () =>
      this.http.put(this.url(), {
        name: this.name(),
        role: this.role(),
        active: this.active(),
        canRunSalesDay: this.role() === 'cashier' && this.canRunSalesDay(),
      }),
    );
  }

  protected savePin(pin: string): Promise<void> {
    return this.finish('PIN guardado', () => this.http.put(this.url('/pin'), { pin }));
  }

  protected removePin(): Promise<void> {
    return this.finish('Ya no tiene PIN', () => this.http.delete(this.url('/pin')));
  }

  protected closeSessions(): Promise<void> {
    return this.finish('Sesiones cerradas', () => this.http.post(this.url('/sign-out'), null));
  }

  protected giveUser(): Promise<void> {
    return this.receivePassword('/user', { username: this.username() });
  }

  protected resetPassword(): Promise<void> {
    return this.receivePassword('/reset-password', null);
  }

  private async finish(
    message: string,
    request: () => ReturnType<HttpClient['put']>,
  ): Promise<void> {
    await this.action.run(async () => {
      await firstValueFrom(request());
      this.saved.emit();
      this.notices.show(message);
      this.finished.emit();
    });
  }

  private async receivePassword(path: string, body: object | null): Promise<void> {
    await this.action.run(async () => {
      const { temporaryPassword } = await firstValueFrom(
        this.http.post<{ temporaryPassword: string }>(this.url(path), body),
      );
      this.saved.emit();
      this.temporary.set(temporaryPassword);
    });
  }

  private url(path = ''): string {
    return `/api/admin/staff/${this.person().id}${path}`;
  }
}
