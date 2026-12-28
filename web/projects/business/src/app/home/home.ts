import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Brand, Icon, IconName } from 'shared';
import { guidePath, GUIDE_STEPS, isGuideOpen } from '../guide/guide-steps';
import { DEVICE_ROLES } from '../session/roles';
import { Session } from '../session/session';
import { worksAtCounter, worksInKitchen } from '../session/start-path';
import { Action } from '../ui/action';
import { isPhone } from '../ui/is-phone';
import { PersonBadge } from '../ui/person-badge';
import { PlanNotice } from '../ui/plan-notice';
import { PracticeStrip } from '../ui/practice-strip';
import { ProblemNote } from '../ui/problem-note';

interface Step {
  readonly title: string;
  readonly detail: string;
  readonly icon: IconName;
  readonly path: string;
  readonly done: boolean;
}

/** Una pantalla a la que se puede ir. */
interface Place {
  readonly name: string;
  readonly use: string;
  readonly icon: IconName;
  readonly path: string;
}

@Component({
  selector: 'app-home',
  imports: [RouterLink, Brand, Icon, PersonBadge, PlanNotice, PracticeStrip, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../ui/tiles.css', './home.css'],
  templateUrl: './home.html',
})
export class Home {
  protected readonly session = inject(Session);
  protected readonly action = new Action();
  protected readonly isOwner = computed(() => this.session.can('manage_business'));

  /** Las pantallas que esta persona puede usar en este equipo. La primera es la suya. */
  protected readonly places = computed<readonly Place[]>(() => {
    const me = this.session.me();
    return [
      ...(worksAtCounter(me) ? [{ ...DEVICE_ROLES.counter, path: 'mostrador' }] : []),
      ...(worksInKitchen(me) ? [{ ...DEVICE_ROLES.kitchen, path: 'cocina' }] : []),
      ...(this.session.can('see_reports')
        ? [
            {
              name: 'Administrar',
              use: 'Menú, reportes y personal',
              icon: DEVICE_ROLES.admin.icon,
              path: 'administrar',
            },
          ]
        : []),
    ];
  });

  private readonly isPhone = isPhone();

  /** Lo que le falta al dueño para que su equipo pueda usar las pantallas. */
  protected readonly steps = computed<readonly Step[]>(() => {
    const person = this.session.person();
    if (!person || !this.isOwner() || person.signedInWith === 'pin') {
      return [];
    }

    const { device, plan } = this.session.me();
    if (device === null && isGuideOpen(plan)) {
      const step = Math.max(1, plan.onboardingStep);
      return [
        {
          title: 'Prepara tu tienda',
          detail: `Paso ${String(step)} de ${String(GUIDE_STEPS.length)}: ${GUIDE_STEPS[step - 1].title.toLowerCase()}`,
          icon: 'sun',
          path: guidePath(step),
          done: false,
        },
      ];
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
      done: device !== null,
    };
    return this.isPhone ? [pin] : [pin, tablet];
  });

  protected readonly next = computed(() => this.steps().find((step) => !step.done));

  protected async leave(): Promise<void> {
    await this.action.run(() => this.session.signOut());
  }
}
