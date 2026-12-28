import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Icon } from 'shared';
import { DeviceRole } from '../api/types';
import { DEVICE_ROLES } from '../session/roles';
import { Session } from '../session/session';
import { startPath } from '../session/start-path';
import { Action } from '../ui/action';
import { ProblemNote } from '../ui/problem-note';

@Component({
  selector: 'app-link-device',
  imports: [Icon, RouterLink, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../ui/tiles.css', './link-device.css'],
  template: `
    <a routerLink="/" class="button back"><al-icon name="back" [size]="22" /> Volver</a>
    <section>
      <h1>¿Qué será esta tableta?</h1>
      @if (session.device(); as device) {
        <p class="soft">Ahora es {{ device.name }}. Puedes cambiarla.</p>
      }
      <ul class="tiles">
        @for (role of roles; track role) {
          <li>
            <button type="button" class="key tile" [disabled]="action.busy()" (click)="link(role)">
              <al-icon [name]="texts[role].icon" [size]="44" />
              <span>
                <strong>{{ texts[role].name }}</strong>
                {{ texts[role].use }}
              </span>
            </button>
          </li>
        }
      </ul>
      <app-problem-note [message]="action.problem()" />
      <p class="soft">En Mostrador y Cocina se cierra tu sesión. Cada quien entra con su PIN.</p>
    </section>
  `,
})
export class LinkDevice {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  protected readonly session = inject(Session);
  protected readonly action = new Action();
  protected readonly texts = DEVICE_ROLES;
  protected readonly roles: readonly DeviceRole[] = ['counter', 'kitchen', 'admin'];

  protected async link(role: DeviceRole): Promise<void> {
    await this.action.run(async () => {
      await firstValueFrom(this.http.post('/api/device/link', { role }));
      await this.session.refresh();
      await this.router.navigateByUrl(
        role === 'admin' ? '/administrar' : startPath(this.session.me()),
      );
    });
  }
}
