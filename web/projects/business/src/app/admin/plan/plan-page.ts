import { HttpClient, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { formatMoney, Icon, Sheet } from 'shared';
import { PlanView } from '../../api/types';
import { guidePath } from '../../guide/guide-steps';
import { fullDate, shortDate } from '../../schedules/dates';
import { PLAN_NAMES } from '../../session/plan-texts';
import { Session } from '../../session/session';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { PageHeader } from '../../ui/page-header';
import { ProblemNote } from '../../ui/problem-note';

const MENU_STEP = guidePath(2);

/** En qué va el plan y, si todavía practica, el botón para empezar a vender de verdad. */
@Component({
  selector: 'app-plan-page',
  imports: [Icon, PageHeader, ProblemNote, RouterLink, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  styles: `
    .status {
      margin-bottom: 28px;
      padding: 24px;
      border-radius: var(--radius-l);
      background: var(--agua);
    }

    .status.attention {
      background: var(--elote);
    }

    .status .tag {
      background: var(--blanco);
    }

    h2 {
      margin: 10px 0 6px;
      font-size: 32px;
    }

    h3 {
      margin: 28px 0 12px;
      font-size: 24px;
    }

    a.row {
      color: inherit;
      text-decoration: none;
    }

    .done {
      background: var(--limon);
      box-shadow: none;
    }
  `,
  template: `
    <app-page-header heading="Tu plan" [back]="{ path: '/administrar/ajustes', name: 'Ajustes' }" />
    @if (page(); as page) {
      <section class="status" [class.attention]="page.needsPayment">
        <span class="tag">{{ page.name }}</span>
        <h2>{{ page.headline }}</h2>
        <p>{{ page.detail }}</p>
      </section>
      @if (page.isPractice) {
        <h3>Antes de empezar</h3>
        <ul class="list">
          @for (task of page.tasks; track task.name) {
            <li>
              @if (task.done) {
                <span class="row done">
                  <al-icon name="check" [size]="28" />
                  <span class="main"
                    ><strong>{{ task.name }}</strong></span
                  >
                </span>
              } @else {
                <a class="row key" [routerLink]="task.path">
                  <al-icon [name]="task.icon" [size]="28" />
                  <span class="main">
                    <strong>{{ task.name }}</strong>
                    <span class="soft">{{ task.how }}</span>
                  </span>
                  <al-icon name="next" [size]="20" />
                </a>
              }
            </li>
          }
        </ul>
      } @else if (justStarted()) {
        <h3>Qué sigue</h3>
        <ul class="list">
          <li>
            <a class="row key" routerLink="/administrar/insumos">
              <al-icon name="box" [size]="28" />
              <span class="main">
                <strong>Cuenta tus insumos</strong>
                <span class="soft">La práctica también los descontó.</span>
              </span>
              <al-icon name="next" [size]="20" />
            </a>
          </li>
          <li class="row">
            <al-icon name="cash" [size]="28" />
            <span class="main">
              <strong>Abre tu caja en el Mostrador</strong>
              <span class="soft">Con el dinero que tengas para dar cambio.</span>
            </span>
          </li>
        </ul>
      }
      <h3>Lo que cuesta</h3>
      <p>{{ page.price }}</p>
      <p>Se paga directo con Antojo Listo. Al registrar tu pago, aquí cambia la fecha.</p>

      @if (page.isPractice) {
        <div class="save-bar">
          <button
            type="button"
            class="button button-primary"
            [disabled]="!page.canStart"
            (click)="confirming.set(true)"
          >
            {{ page.startLabel }}
          </button>
        </div>
      }
      @if (confirming()) {
        <al-sheet [heading]="'¿' + page.startLabel + '?'" (closed)="confirming.set(false)">
          <div class="stack">
            <p>
              Se acaba la práctica y no hay regreso. Lo que vendas desde ahora cuenta en tus cortes
              y reportes.
            </p>
            <p>{{ page.offer }}</p>
            <app-problem-note [message]="action.problem()" />
            <div class="actions">
              <button type="button" class="button" (click)="confirming.set(false)">
                Todavía no
              </button>
              <button
                type="button"
                class="button button-primary"
                [disabled]="action.busy()"
                (click)="start()"
              >
                Sí, empezar
              </button>
            </div>
          </div>
        </al-sheet>
      }
    } @else if (plan.error()) {
      <p>No pudimos cargar tu plan.</p>
      <button type="button" class="button" (click)="plan.reload()">Reintentar</button>
    } @else {
      <p role="status">Cargando…</p>
    }
  `,
})
export class PlanPage {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly notices = inject(Notices);
  protected readonly plan = httpResource<PlanView>(() => '/api/admin/plan');
  protected readonly action = new Action();
  protected readonly confirming = signal(false);
  protected readonly justStarted = signal(false);
  protected readonly page = computed(() =>
    this.plan.hasValue() ? describePlan(this.plan.value()) : null,
  );

  protected async start(): Promise<void> {
    await this.action.run(async () => {
      await firstValueFrom(this.http.post('/api/admin/plan/start', null));
      this.confirming.set(false);
      this.justStarted.set(true);
      this.plan.reload();
      await this.session.refresh();
      this.notices.show('Listo. Ya vendes de verdad');
    });
  }
}

function describePlan(plan: PlanView) {
  const { status, isPractice, trialDays, paidUntil } = plan;
  const tasks = [
    {
      name: 'Arma tu menú',
      how: 'Agrega lo que vendes.',
      done: plan.hasProducts,
      icon: 'chips' as const,
      path: MENU_STEP,
    },
    {
      name: 'Confirma tus precios',
      how: 'Todavía son de ejemplo.',
      done: plan.hasProducts && !plan.hasSamplePrices,
      icon: 'edit' as const,
      path: MENU_STEP,
    },
    {
      name: 'Haz el corte de práctica',
      how: 'Hay una caja abierta. Ciérrala en el Mostrador.',
      done: !plan.hasOpenDay,
      icon: 'cash' as const,
      path: '/administrar/hoy',
    },
  ];
  return {
    ...describeStatus(plan),
    name: PLAN_NAMES[status],
    isPractice,
    needsPayment: status === 'past_due' || status === 'suspended',
    price: `${formatMoney(plan.monthlyPrice)} al mes, con todo incluido.`,
    startLabel: paidUntil === null ? 'Empezar prueba' : 'Empezar a vender',
    offer:
      paidUntil === null
        ? `Tienes ${String(trialDays)} días gratis.`
        : `Tu pago cubre hasta el ${fullDate(paidUntil)}.`,
    tasks,
    canStart: status !== 'suspended' && tasks.every((task) => task.done),
  };
}

function describeStatus({ status, lastDay, pausesOn, trialDays }: PlanView): {
  readonly headline: string;
  readonly detail: string;
} {
  const last = lastDay === null ? '' : fullDate(lastDay);
  const pause = pausesOn === null ? '' : shortDate(pausesOn);
  switch (status) {
    case 'practice':
      return {
        headline: 'Practica sin miedo',
        detail: `Nada cuenta todavía. Cuando empieces, tienes ${String(trialDays)} días gratis.`,
      };
    case 'trial':
      return {
        headline: `Gratis hasta el ${last}`,
        detail: `Paga antes del ${pause} para seguir abriendo caja.`,
      };
    case 'active':
      return { headline: `Pagado hasta el ${last}`, detail: 'No tienes nada pendiente.' };
    case 'past_due':
      return {
        headline: `Terminó el ${last}`,
        detail: `Sigues vendiendo normal, pero desde el ${pause} no podrás abrir caja.`,
      };
    case 'suspended':
      return {
        headline: 'No puedes abrir caja',
        detail: 'Todo lo tuyo sigue aquí para consultarlo. Paga para volver a vender.',
      };
  }
}
