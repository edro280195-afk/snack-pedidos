import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Session } from '../session/session';
import { Action } from '../ui/action';
import { Notices } from '../ui/notices';
import { PinSetup } from '../ui/pin-setup';

@Component({
  selector: 'app-pin-step',
  imports: [PinSetup],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    p {
      margin-bottom: 16px;
      font-size: 20px;
      font-weight: 700;
    }
  `,
  template: `
    @if (hasPin() && !changing()) {
      <p>Ya tienes tu PIN.</p>
      <button type="button" class="button" (click)="changing.set(true)">Cambiarlo</button>
    } @else {
      <app-pin-setup [busy]="action.busy()" [problem]="action.problem()" (chosen)="save($event)" />
    }
  `,
})
export class PinStep {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();
  protected readonly changing = signal(false);
  protected readonly hasPin = computed(() => this.session.person()?.hasPin === true);

  protected async save(pin: string): Promise<void> {
    await this.action.run(async () => {
      await firstValueFrom(this.http.put('/api/auth/my-pin', { pin }));
      await this.session.refresh();
      this.changing.set(false);
      this.notices.show('Tu PIN quedó listo');
    });
  }
}
