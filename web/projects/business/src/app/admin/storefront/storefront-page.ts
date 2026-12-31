import { HttpClient, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Help, Icon, MapPoint } from 'shared';
import {
  OpeningHours,
  PlanView,
  Storefront,
  StorefrontView,
  StoreVisibility,
} from '../../api/types';
import { CUSTOMER_PAGE_URL } from '../../customer-url';
import { Session } from '../../session/session';
import { worksAtCounter } from '../../session/start-path';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { PageHeader } from '../../ui/page-header';
import { ProblemNote } from '../../ui/problem-note';
import { refreshWhileVisible } from '../../ui/refresh-while-visible';
import { Placed } from '../place/place.types';
import { PlaceFinder } from '../place/place-finder';
import { TaskList } from '../plan/task-list';
import { BlockedList } from './blocked-list';
import { CoverField } from './cover-field';
import { missingTasks } from './missing-tasks';

/** Lo que falta casi siempre se resuelve en otra tableta, con esta pantalla abierta. */
const REFRESH_MS = 30_000;

const EMPTY: Storefront = {
  listed: false,
  address: '',
  state: '',
  city: '',
  latitude: null,
  longitude: null,
  phone: null,
  coverId: null,
  takesOrders: false,
};

/** Cómo lo ve la gente ahora, dicho sin rodeos. */
const STATUS: Readonly<Record<StoreVisibility, string>> = {
  visible: 'Tu negocio ya aparece en Antojo Listo',
  off: 'Tu negocio no aparece. Enciéndelo cuando quieras',
  practice: 'Tu negocio todavía no aparece: sigues en práctica',
  paused: 'No aparece porque tu plan está en pausa',
};

/** Donde el dueño decide si cualquiera puede encontrar su negocio, y dice cómo llegar. */
@Component({
  selector: 'app-storefront-page',
  imports: [
    BlockedList,
    CoverField,
    FormsModule,
    Help,
    Icon,
    PageHeader,
    PlaceFinder,
    ProblemNote,
    TaskList,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  styles: `
    form {
      max-width: 680px;
    }

    .status {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      max-width: 680px;
      margin-bottom: 18px;
      padding: 14px 18px;
      border-radius: var(--radius-l);
      background: var(--blanco);
      box-shadow: inset 0 0 0 2px var(--linea);
      font-weight: 700;
    }

    .status.on {
      background: var(--limon);
      box-shadow: none;
    }

    .missing {
      max-width: 680px;
      margin-bottom: 28px;
    }

    .missing h2 {
      margin: 0 0 12px;
    }

    .status span {
      flex: 1 1 220px;
    }

    h2 {
      margin-top: 14px;
      font-size: 26px;
    }

    .place {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
      gap: 18px;
    }
  `,
  template: `
    <app-page-header
      heading="Aparecer en Antojo Listo"
      [back]="{ path: '/administrar/ajustes', name: 'Ajustes' }"
    />

    @if (view.error()) {
      <p>No pudimos cargar tus datos.</p>
      <button type="button" class="button" (click)="view.reload()">Reintentar</button>
    } @else if (view.hasValue()) {
      <p #top class="status" role="status" [class.on]="view.value().visibility === 'visible'">
        <al-icon [name]="view.value().visibility === 'visible' ? 'check' : 'eye-off'" [size]="26" />
        <span>{{ status() }}</span>
        @if (view.value().visibility === 'visible') {
          <a class="button button-small" target="_blank" rel="noopener" [href]="pageUrl()">
            Ver mi página
          </a>
        }
      </p>
      @if (missing().length > 0) {
        <section class="missing">
          <h2>
            {{
              view.value().visibility === 'visible' ? 'Para que te puedan pedir' : 'Lo que te falta'
            }}
          </h2>
          <app-task-list [tasks]="missing()" />
        </section>
      }
      <form (ngSubmit)="save()">
        <label class="check key">
          <input
            type="checkbox"
            name="listed"
            [ngModel]="draft().listed"
            (ngModelChange)="change({ listed: $event })"
          />
          Que la gente encuentre mi negocio
        </label>
        <p class="soft">
          Cualquier persona verá tu nombre, logo, dirección, horario y menú con precios. Nunca tus
          ventas, tus costos ni tus clientes.
        </p>
        <label class="check key">
          <input
            type="checkbox"
            name="takesOrders"
            [disabled]="!draft().listed"
            [ngModel]="draft().takesOrders"
            (ngModelChange)="change({ takesOrders: $event })"
          />
          Recibir pedidos por la app
        </label>
        <p class="soft">
          {{
            draft().listed
              ? 'Te avisa en Mostrador con el teléfono del cliente, para que confirmes antes de prepararlo. Tú dices en cuánto queda y te paga al recoger. Solo pueden pedir con la caja abierta. En la tableta con la app instalada suena aunque la pantalla esté apagada.'
              : 'Primero enciende que la gente encuentre tu negocio.'
          }}
        </p>
        <app-cover-field
          [photosUrl]="view.value().photosUrl"
          [coverId]="draft().coverId"
          (coverIdChange)="change({ coverId: $event })"
        />
        <h2>¿Dónde estás?</h2>
        <app-place-finder
          ask="Busca tu dirección"
          help="Escribe la calle, el número y la ciudad, o el nombre de un lugar que esté junto. Luego dejas el pin en tu puerta. También puedes pegar las coordenadas de Google Maps."
          example="Hidalgo 120, Reynosa"
          pinHeading="Deja el pin en tu puerta"
          [point]="point()"
          (placed)="place($event)"
        />
        <div class="field">
          <div class="ask">
            <label for="address">Dirección</label>
            <al-help
              about="Dirección"
              text="Así la lee la gente. Se llena sola al buscar y puedes corregirla o agregar una seña: frente a la plaza."
            />
          </div>
          <input
            class="input"
            id="address"
            name="address"
            autocomplete="off"
            maxlength="160"
            placeholder="Hidalgo 120, Centro"
            [ngModel]="draft().address"
            (ngModelChange)="change({ address: $event })"
          />
        </div>
        <div class="place">
          <label class="field">
            Ciudad
            <input
              class="input"
              name="city"
              autocomplete="off"
              maxlength="60"
              [ngModel]="draft().city"
              (ngModelChange)="change({ city: $event })"
            />
          </label>
          <label class="field">
            Estado
            <select
              class="input"
              name="state"
              [ngModel]="draft().state"
              (ngModelChange)="change({ state: $event })"
            >
              <option value="" disabled>Elige</option>
              @for (state of view.value().states; track state) {
                <option [value]="state">{{ state }}</option>
              }
            </select>
          </label>
        </div>
        <div class="field">
          <div class="ask">
            <label for="phone">Teléfono</label>
            <al-help
              about="Teléfono"
              text="Es opcional. Si lo pones, cualquiera podrá llamarte desde tu página."
            />
          </div>
          <input
            class="input"
            id="phone"
            name="phone"
            type="tel"
            autocomplete="off"
            maxlength="20"
            placeholder="Opcional"
            [ngModel]="draft().phone"
            (ngModelChange)="change({ phone: $event || null })"
          />
        </div>
        <app-problem-note [message]="action.problem()" />
        <div class="save-bar">
          <button
            type="submit"
            class="button button-primary"
            [disabled]="action.busy() || !hasChanges()"
          >
            Guardar
          </button>
        </div>
      </form>
      <app-blocked-list />
    } @else {
      <p role="status">Cargando…</p>
    }
  `,
})
export class StorefrontPage {
  private readonly http = inject(HttpClient);
  private readonly notices = inject(Notices);
  private readonly customerUrl = inject(CUSTOMER_PAGE_URL);
  private readonly session = inject(Session);
  private readonly top = viewChild<ElementRef<HTMLElement>>('top');

  protected readonly view = httpResource<StorefrontView>(() => '/api/admin/storefront');
  private readonly saved = computed(() =>
    this.view.hasValue() ? (this.view.value().store ?? EMPTY) : EMPTY,
  );
  /** Solo hace falta saberlo si el dueño ya quiso aparecer. */
  private readonly plan = httpResource<PlanView>(() =>
    this.saved().listed ? '/api/admin/plan' : undefined,
  );
  private readonly hours = httpResource<OpeningHours>(() =>
    this.saved().listed ? '/api/admin/hours' : undefined,
  );
  protected readonly missing = computed(() =>
    this.plan.hasValue() && this.hours.hasValue()
      ? missingTasks({
          plan: this.plan.value(),
          hours: this.hours.value(),
          takesOrders: this.saved().takesOrders,
          atCounter: worksAtCounter(this.session.me()),
        })
      : [],
  );
  protected readonly draft = linkedSignal(() => this.saved());
  protected readonly action = new Action();
  protected readonly hasChanges = computed(
    () => JSON.stringify(this.draft()) !== JSON.stringify(this.saved()),
  );
  protected readonly status = computed(() =>
    this.view.hasValue() ? STATUS[this.view.value().visibility] : '',
  );
  protected readonly pageUrl = computed(() =>
    this.view.hasValue() ? this.customerUrl + this.view.value().path : '',
  );
  protected readonly point = computed((): MapPoint | null => {
    const { latitude, longitude } = this.draft();
    return latitude === null || longitude === null ? null : { latitude, longitude };
  });

  constructor() {
    refreshWhileVisible(() => {
      if (this.missing().length > 0) {
        this.plan.reload();
        this.hours.reload();
      }
    }, REFRESH_MS);
  }

  protected change(part: Partial<Storefront>): void {
    this.draft.update((draft) => ({ ...draft, ...part }));
  }

  /** Lo que se buscó llena la dirección. Con solo mover el pin, lo que ya escribió el dueño se respeta. */
  protected place({ point, place, searched }: Placed): void {
    this.change({ latitude: point.latitude, longitude: point.longitude });
    if (place !== null) {
      const { address, city, state } = this.draft();
      const pick = (mine: string, found: string | null): string =>
        found && (searched || !mine.trim()) ? found : mine;
      this.change({
        address: pick(address, place.address),
        city: pick(city, place.city),
        state: pick(state, place.state),
      });
    }
  }

  protected async save(): Promise<void> {
    await this.action.run(async () => {
      const view = await firstValueFrom(
        this.http.put<StorefrontView>('/api/admin/storefront', this.draft()),
      );
      this.view.set(view);
      if (view.visibility === 'practice') {
        // Guardar queda hasta abajo: sin esto, el dueño cree que ya aparece.
        this.notices.show('Guardado. Mira qué te falta para aparecer');
        this.top()?.nativeElement.scrollIntoView({ block: 'center' });
      } else {
        this.notices.show('Guardado');
      }
    });
  }
}
