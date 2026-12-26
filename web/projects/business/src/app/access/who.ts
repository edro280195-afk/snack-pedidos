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
import { DevicePerson } from '../api/types';
import { Session } from '../session/session';
import { startPath } from '../session/start-path';
import { Action } from '../ui/action';
import { PersonBadge } from '../ui/person-badge';
import { PinPad } from '../ui/pin-pad';
import { ProblemNote } from '../ui/problem-note';

/** Pantalla de reposo de una tableta vinculada: tocas tu nombre y pones tu PIN. */
@Component({
  selector: 'app-who',
  imports: [RouterLink, PersonBadge, PinPad, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './who.css',
  templateUrl: './who.html',
})
export class Who {
  private readonly router = inject(Router);
  protected readonly session = inject(Session);
  protected readonly people = httpResource<DevicePerson[]>(() => '/api/device/people', {
    defaultValue: [],
  });
  protected readonly withPin = computed(() =>
    this.people.hasValue() && this.session.business()?.pinEnabled
      ? this.people.value().filter((person) => person.hasPin)
      : [],
  );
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
