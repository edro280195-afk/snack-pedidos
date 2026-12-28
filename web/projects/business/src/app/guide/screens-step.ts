import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Icon } from 'shared';
import { DevicesPage } from '../admin/devices/devices-page';
import { Session } from '../session/session';
import { Action } from '../ui/action';
import { isPhone } from '../ui/is-phone';
import { ProblemNote } from '../ui/problem-note';
import { GuideProgress } from './guide-progress';
import { GUIDE_DONE } from './guide-steps';

@Component({
  selector: 'app-screens-step',
  imports: [DevicesPage, Icon, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .button {
      margin-bottom: 20px;
    }
  `,
  template: `
    @if (canLink) {
      <button type="button" class="button" [disabled]="action.busy()" (click)="link()">
        <al-icon name="tablet" [size]="22" /> Vincular esta tableta
      </button>
      <app-problem-note [message]="action.problem()" />
    }
    <app-devices-page [guided]="true" />
  `,
})
export class ScreensStep {
  private readonly router = inject(Router);
  private readonly progress = inject(GuideProgress);
  protected readonly action = new Action();
  protected readonly canLink = !isPhone() && inject(Session).device() === null;

  /** Al vincularla se cierra la sesión del dueño, así que su arranque se da por terminado antes de salir. */
  protected async link(): Promise<void> {
    if (await this.action.run(() => this.progress.reach(GUIDE_DONE))) {
      await this.router.navigateByUrl('/vincular');
    }
  }
}
