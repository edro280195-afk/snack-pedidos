import { HttpClient, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Icon, Sheet } from 'shared';
import { DeviceListItem } from '../../api/types';
import { DEVICE_ROLES } from '../../session/roles';
import { Session } from '../../session/session';
import { Action } from '../../ui/action';
import { HeaderAction } from '../../ui/header-action';
import { Notices } from '../../ui/notices';
import { PageHeader } from '../../ui/page-header';
import { ProblemNote } from '../../ui/problem-note';
import { timeAgo } from '../time-ago';

@Component({
  selector: 'app-devices-page',
  imports: [FormsModule, HeaderAction, Icon, PageHeader, ProblemNote, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  templateUrl: './devices-page.html',
})
export class DevicesPage {
  /** Dentro del arranque guiado, que ya trae su título. */
  readonly guided = input(false);

  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly notices = inject(Notices);
  protected readonly devices = httpResource<DeviceListItem[]>(() => '/api/admin/devices', {
    defaultValue: [],
  });
  protected readonly rows = computed(() => {
    const now = Date.now();
    return this.devices.value().map((device) => ({
      device,
      text: DEVICE_ROLES[device.role],
      signal: timeAgo(device.lastSeenAt, now),
    }));
  });

  protected readonly action = new Action();
  protected readonly addingTv = signal(false);
  protected readonly code = signal('');
  protected readonly editing = signal<DeviceListItem | null>(null);
  protected readonly name = signal('');
  protected readonly confirming = signal(false);

  protected addTv(): void {
    this.action.problem.set(null);
    this.code.set('');
    this.addingTv.set(true);
  }

  protected edit(device: DeviceListItem): void {
    this.action.problem.set(null);
    this.name.set(device.name);
    this.confirming.set(false);
    this.editing.set(device);
  }

  protected async approve(): Promise<void> {
    await this.action.run(async () => {
      await firstValueFrom(this.http.post('/api/admin/devices/approve', { code: this.code() }));
      this.finish('Tele vinculada');
    });
  }

  protected async rename(device: DeviceListItem): Promise<void> {
    await this.action.run(async () => {
      await firstValueFrom(this.http.put(`/api/admin/devices/${device.id}`, { name: this.name() }));
      this.finish('Guardado');
    });
  }

  protected async unlink(device: DeviceListItem): Promise<void> {
    await this.action.run(async () => {
      await firstValueFrom(this.http.delete(`/api/admin/devices/${device.id}`));
      if (device.isThisDevice) {
        await this.session.goToStart();
      } else {
        this.finish(`${device.name} quedó desvinculada`);
      }
    });
  }

  protected close(): void {
    this.addingTv.set(false);
    this.editing.set(null);
  }

  private finish(message: string): void {
    this.close();
    this.devices.reload();
    this.notices.show(message);
  }
}
