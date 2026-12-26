import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Brand, Icon, IconName } from 'shared';
import { Session } from '../session/session';
import { worksAtCounter, worksInKitchen } from '../session/start-path';
import { Action } from '../ui/action';
import { PersonBadge } from '../ui/person-badge';
import { ProblemNote } from '../ui/problem-note';

/** Más angosto que esto es un celular: no se ofrece como pantalla del negocio. */
const SMALLEST_TABLET = 600;

interface Step {
  readonly title: string;
  readonly detail: string;
  readonly icon: IconName;
  readonly path: string;
  readonly done: boolean;
}

@Component({
  selector: 'app-home',
  imports: [RouterLink, Brand, Icon, PersonBadge, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './home.css',
  templateUrl: './home.html',
})
export class Home {
  protected readonly session = inject(Session);
  protected readonly action = new Action();
  protected readonly isOwner = computed(() => this.session.can('manage_business'));
  protected readonly administers = computed(() => this.session.can('see_reports'));
  protected readonly sells = computed(() => worksAtCounter(this.session.me()));
  protected readonly cooks = computed(() => worksInKitchen(this.session.me()));

  private readonly isPhone = window.innerWidth < SMALLEST_TABLET;

  /** Lo que le falta al dueño para que su equipo pueda usar las pantallas. */
  protected readonly steps = computed<readonly Step[]>(() => {
    const person = this.session.person();
    if (!person || !this.isOwner() || person.signedInWith === 'pin') {
      return [];
    }

    const pin: Step = {
      title: 'Crea tu PIN',
      detail: 'Para entrar rápido en las tabletas',
      icon: 'key',
      path: '/mi-cuenta',
      done: person.hasPin,
    };
    const tablet: Step = {
      title: 'Vincula esta tableta',
      detail: 'Mostrador, Cocina o Administración',
      icon: 'tablet',
      path: '/vincular',
      done: this.session.device() !== null,
    };
    return this.isPhone ? [pin] : [pin, tablet];
  });

  protected readonly next = computed(() => this.steps().find((step) => !step.done));

  protected async leave(): Promise<void> {
    await this.action.run(() => this.session.signOut());
  }
}
