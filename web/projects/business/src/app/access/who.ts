import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Icon } from 'shared';
import { DevicePerson } from '../api/types';
import { OfflineAccess } from '../session/offline-access';
import { Session } from '../session/session';
import { startPath } from '../session/start-path';
import { Action } from '../ui/action';
import { PersonBadge } from '../ui/person-badge';
import { PinPad } from '../ui/pin-pad';
import { ProblemNote } from '../ui/problem-note';

/** Si el servidor no contesta en este tiempo, no hay por qué dejar esperando a quien va a vender. */
const PATIENCE_MS = 6_000;

/** Pantalla de reposo de una tableta vinculada: tocas tu nombre y pones tu PIN. */
@Component({
  selector: 'app-who',
  imports: [Icon, RouterLink, PersonBadge, PinPad, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './who.css',
  templateUrl: './who.html',
})
export class Who {
  private readonly router = inject(Router);
  protected readonly session = inject(Session);
  private readonly offline = inject(OfflineAccess);
  protected readonly people = httpResource<DevicePerson[]>(
    () => ({ url: '/api/device/people', timeout: PATIENCE_MS }),
    { defaultValue: [] },
  );

  /** Sin internet, los que esta tableta ya conoce. */
  protected readonly known = computed(() => (this.people.error() ? this.offline.people() : []));
  protected readonly withPin = computed(() => {
    if (!this.session.business()?.pinEnabled) {
      return [];
    }

    return this.people.hasValue()
      ? this.people.value().filter((person) => person.hasPin)
      : this.known();
  });
  protected readonly action = new Action();
  protected readonly selected = signal<DevicePerson | null>(null);
  private readonly pad = viewChild(PinPad);

  protected select(person: DevicePerson): void {
    this.selected.set(person);
    this.pad()?.clear();
    this.action.problem.set(null);
  }

  protected async enter(person: DevicePerson, pin: string): Promise<void> {
    const entered = await this.action.run(async () => {
      await this.session.enterPin(person.id, pin);
      await this.router.navigateByUrl(startPath(this.session.me()));
    });
    if (!entered) {
      this.pad()?.clear();
    }
  }
}
