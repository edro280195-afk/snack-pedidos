import { HttpClient, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Icon, Sheet } from 'shared';
import { fullDate, todayIn } from '../schedules/dates';
import { PLAN_NAMES } from '../session/plan-texts';
import { Action } from '../ui/action';
import { Notices } from '../ui/notices';
import { PageHeader } from '../ui/page-header';
import { ProblemNote } from '../ui/problem-note';
import { AccessLink } from './access-link';
import { BusinessesStore } from './businesses-store';
import { PauseForm } from './pause-form';
import { PaymentForm } from './payment-form';
import { describeEntry, lastActivity, planLine, zoneName } from './platform-texts';
import { BusinessDetail, BusinessOwner } from './platform-types';

type Open =
  | { readonly kind: 'payment' }
  | { readonly kind: 'pause' }
  | { readonly kind: 'access'; readonly owner: BusinessOwner };

/** Cómo va el plan de un negocio y qué hemos hecho con él. No enseña ventas, pedidos ni clientes. */
@Component({
  selector: 'app-business-page',
  imports: [AccessLink, Icon, PageHeader, PauseForm, PaymentForm, ProblemNote, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin/admin-page.css',
  styles: `
    .status {
      padding: 22px 24px;
      border-radius: var(--radius-l);
      background: var(--agua);
    }

    .status.attention {
      background: var(--elote);
    }

    .status .tag {
      background: var(--blanco);
    }

    .status p {
      margin-top: 8px;
      font-size: 22px;
      font-weight: 700;
    }

    h1,
    dd {
      overflow-wrap: anywhere;
    }

    h2 {
      margin: 32px 0 12px;
      font-size: 26px;
    }

    dl {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr));
      gap: 16px;
      margin: 22px 0 0;
    }

    dt {
      color: var(--gris);
    }

    dd {
      margin: 0;
      font-weight: 700;
    }

    .actions {
      margin-top: 22px;
    }
  `,
  template: `
    <app-page-header
      [heading]="page()?.name ?? 'Negocio'"
      [back]="{ path: '/plataforma', name: 'Negocios' }"
    >
      @if (page() && store.monthlyPrice()) {
        <button
          type="button"
          class="button button-primary main-action"
          (click)="open.set({ kind: 'payment' })"
        >
          <al-icon name="card" [size]="24" />
          <span>Registrar <span class="phone-hidden">pago</span></span>
        </button>
      }
    </app-page-header>
    @if (page(); as page) {
      <section class="status" [class.attention]="page.needsPayment">
        <span class="tag">{{ page.status }}</span>
        <p>{{ page.line }}</p>
      </section>
      <dl>
        @for (fact of page.facts; track fact.name) {
          <div>
            <dt>{{ fact.name }}</dt>
            <dd>{{ fact.value }}</dd>
          </div>
        }
      </dl>
      <div class="actions">
        @if (page.isPaused) {
          <button type="button" class="button" [disabled]="action.busy()" (click)="resume()">
            Quitar pausa
          </button>
        } @else {
          <button type="button" class="button" (click)="open.set({ kind: 'pause' })">
            Poner en pausa
          </button>
        }
      </div>
      <app-problem-note [message]="action.problem()" />

      <h2>Dueños</h2>
      <ul class="list">
        @for (owner of page.owners; track owner.username) {
          <li class="row">
            <span class="main">
              <strong>{{ owner.name }}</strong>
              <span class="soft">{{ owner.username }}</span>
            </span>
            <button type="button" class="button" (click)="open.set({ kind: 'access', owner })">
              <al-icon name="key" [size]="22" /> Darle acceso
            </button>
          </li>
        }
      </ul>

      <h2>Historial</h2>
      <ul class="list">
        @for (entry of page.history; track entry.id) {
          <li class="row">
            <span class="main">
              <strong>{{ entry.text }}</strong>
              <span class="soft">{{ entry.when }} · {{ entry.actor }}</span>
            </span>
          </li>
        }
      </ul>

      @if (store.monthlyPrice(); as price) {
        @if (open()?.kind === 'payment') {
          <al-sheet heading="Registrar pago" (closed)="open.set(null)">
            <app-payment-form
              [business]="page.summary"
              [monthlyPrice]="price"
              (saved)="changed('Pago registrado')"
            />
          </al-sheet>
        }
      }
      @if (open(); as sheet) {
        @if (sheet.kind === 'pause') {
          <al-sheet [heading]="'¿Pausar ' + page.name + '?'" (closed)="open.set(null)">
            <app-pause-form [businessId]="id()" (saved)="changed('Quedó en pausa')" />
          </al-sheet>
        } @else if (sheet.kind === 'access') {
          <al-sheet [heading]="'Acceso para ' + sheet.owner.name" (closed)="closeAccess()">
            <app-access-link [businessId]="id()" [owner]="sheet.owner" (done)="closeAccess()" />
          </al-sheet>
        }
      }
    } @else if (detail.error()) {
      <p>No pudimos cargar este negocio.</p>
      <button type="button" class="button" (click)="detail.reload()">Reintentar</button>
    } @else {
      <p role="status">Cargando…</p>
    }
  `,
})
export class BusinessPage {
  /** De la dirección: /plataforma/:id. */
  readonly id = input.required<string>();

  private readonly http = inject(HttpClient);
  private readonly notices = inject(Notices);
  protected readonly store = inject(BusinessesStore);
  protected readonly action = new Action();
  protected readonly open = signal<Open | null>(null);
  protected readonly detail = httpResource<BusinessDetail>(
    () => `/api/platform/businesses/${this.id()}`,
  );
  protected readonly page = computed(() =>
    this.detail.hasValue() ? describe(this.detail.value(), Date.now()) : null,
  );

  protected async resume(): Promise<void> {
    const resumed = await this.action.run(async () => {
      await firstValueFrom(this.http.post(`/api/platform/businesses/${this.id()}/resume`, null));
    });
    if (resumed) {
      this.changed('Ya puede abrir caja');
    }
  }

  protected changed(notice: string): void {
    this.open.set(null);
    this.action.problem.set(null);
    this.detail.reload();
    this.store.list.reload();
    this.notices.show(notice);
  }

  /** El enlace que se haya creado ya está en el historial. */
  protected closeAccess(): void {
    this.open.set(null);
    this.detail.reload();
  }
}

const WHEN = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function describe({ summary, owners, people, devices, history }: BusinessDetail, now: number) {
  const { name, plan, slug, timezone, createdAt, lastSeenAt } = summary;
  return {
    summary,
    name,
    status: PLAN_NAMES[plan],
    line: planLine(summary),
    isPaused: plan === 'suspended',
    needsPayment: plan === 'past_due' || plan === 'suspended',
    owners,
    facts: [
      { name: 'Última actividad', value: lastActivity(lastSeenAt, now) },
      { name: 'Personas', value: String(people) },
      { name: 'Pantallas', value: String(devices) },
      { name: 'Con nosotros desde', value: fullDate(todayIn(timezone, new Date(createdAt))) },
      { name: 'Nombre corto', value: slug },
      { name: 'Zona horaria', value: zoneName(timezone) },
    ],
    history: history.map((entry) => ({
      id: entry.id,
      text: describeEntry(entry),
      when: WHEN.format(new Date(entry.createdAt)),
      actor: entry.actor,
    })),
  };
}
