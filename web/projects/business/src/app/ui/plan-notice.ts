import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from 'shared';
import { planNotice } from '../session/plan-texts';
import { Session } from '../session/session';

/** Solo el dueño lo ve: a su equipo y a sus clientes no les toca resolverlo. */
@Component({
  selector: 'app-plan-notice',
  imports: [Icon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* Sin aviso no deja un hueco donde lo pongan. */
    :host(:empty) {
      display: none;
    }

    a {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 56px;
      margin-bottom: 20px;
      padding: 12px 18px;
      border-radius: var(--radius-m);
      background: var(--elote);
      color: var(--tinta);
      font-weight: 700;
      text-decoration: none;
    }

    span {
      flex: 1;
    }
  `,
  template: `
    @if (text(); as text) {
      <a routerLink="/administrar/ajustes/plan">
        <al-icon name="warning" [size]="24" /> <span>{{ text }}</span>
        <al-icon name="next" [size]="20" />
      </a>
    }
  `,
})
export class PlanNotice {
  private readonly session = inject(Session);
  protected readonly text = computed(() => {
    const { plan } = this.session.me();
    return plan ? planNotice(plan) : null;
  });
}
