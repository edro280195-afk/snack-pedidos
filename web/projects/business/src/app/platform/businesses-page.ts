import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Icon, Sheet } from 'shared';
import { PLAN_NAMES } from '../session/plan-texts';
import { PageHeader } from '../ui/page-header';
import { BusinessForm } from './business-form';
import { BusinessesStore } from './businesses-store';
import { lastActivity, planLine, suggestSlug } from './platform-texts';

/** Con menos que esto se encuentran a la vista. */
const SEARCH_FROM = 7;

@Component({
  selector: 'app-businesses-page',
  imports: [BusinessForm, FormsModule, Icon, PageHeader, RouterLink, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin/admin-page.css',
  styles: `
    a.row {
      color: inherit;
      text-decoration: none;
    }

    .field {
      margin-bottom: 18px;
    }

    /* En celular la etiqueta baja sola, y la flecha se queda a la derecha. */
    @media (max-width: 599px) {
      .tag {
        order: 1;
      }
    }
  `,
  template: `
    <app-page-header heading="Negocios" [back]="null">
      <button type="button" class="button button-primary main-action" (click)="creating.set(true)">
        <al-icon name="plus" [size]="24" />
        <span>Agregar <span class="phone-hidden">negocio</span></span>
      </button>
    </app-page-header>
    @if (store.list.hasValue()) {
      @if (canSearch()) {
        <label class="field">
          Buscar
          <input
            class="input"
            type="search"
            name="search"
            autocomplete="off"
            maxlength="60"
            [(ngModel)]="search"
          />
        </label>
      }
      <ul class="list">
        @for (row of rows(); track row.id) {
          <li>
            <a class="row key" [routerLink]="['/plataforma', row.id]">
              <span class="main">
                <strong>{{ row.name }}</strong>
                <span>{{ row.line }}</span>
                <br />
                <span class="soft">{{ row.activity }}</span>
              </span>
              <span class="tag" [class.attention]="row.needsPayment">{{ row.status }}</span>
              <al-icon name="next" [size]="20" />
            </a>
          </li>
        } @empty {
          <li>{{ canSearch() ? 'Ninguno se llama así.' : 'Todavía no hay negocios.' }}</li>
        }
      </ul>
    } @else if (store.list.error()) {
      <p>No pudimos cargar los negocios.</p>
      <button type="button" class="button" (click)="store.list.reload()">Reintentar</button>
    } @else {
      <p role="status">Cargando…</p>
    }

    @if (creating()) {
      <al-sheet heading="Agregar negocio" (closed)="creating.set(false)">
        <app-business-form (finished)="open($event)" />
      </al-sheet>
    }
  `,
})
export class BusinessesPage {
  private readonly router = inject(Router);
  private readonly openedAt = Date.now();
  protected readonly store = inject(BusinessesStore);
  protected readonly creating = signal(false);
  protected readonly search = signal('');
  protected readonly canSearch = computed(() => this.store.businesses().length >= SEARCH_FROM);
  protected readonly rows = computed(() => {
    // Sin acentos ni mayúsculas: "dona" encuentra a "Doña".
    const wanted = suggestSlug(this.search());
    return this.store
      .businesses()
      .filter(({ name, slug }) => slug.includes(wanted) || suggestSlug(name).includes(wanted))
      .map((business) => ({
        id: business.id,
        name: business.name,
        line: planLine(business),
        activity: lastActivity(business.lastSeenAt, this.openedAt),
        status: PLAN_NAMES[business.plan],
        needsPayment: business.plan === 'past_due' || business.plan === 'suspended',
      }));
  });

  protected async open(id: string): Promise<void> {
    this.store.list.reload();
    await this.router.navigate(['/plataforma', id]);
  }
}
