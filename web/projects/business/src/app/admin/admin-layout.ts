import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Icon, IconName, Sheet } from 'shared';
import { Permission } from '../api/types';
import { Session } from '../session/session';
import { HeaderActions } from '../ui/header-action';
import { PlanNotice } from '../ui/plan-notice';
import { PracticeStrip } from '../ui/practice-strip';

interface Section {
  readonly path: string;
  readonly name: string;
  readonly icon: IconName;
  readonly permission: Permission;
}

const SECTIONS: readonly Section[] = [
  { path: '/administrar/hoy', name: 'Hoy', icon: 'sun', permission: 'see_reports' },
  { path: '/administrar/menu', name: 'Menú', icon: 'chips', permission: 'manage_operation' },
  { path: '/administrar/insumos', name: 'Insumos', icon: 'box', permission: 'manage_operation' },
  { path: '/administrar/reportes', name: 'Reportes', icon: 'chart', permission: 'see_reports' },
  { path: '/administrar/cortes', name: 'Cortes', icon: 'cash', permission: 'see_reports' },
  { path: '/administrar/personal', name: 'Personal', icon: 'people', permission: 'see_reports' },
  { path: '/administrar/horario', name: 'Horario', icon: 'clock', permission: 'manage_operation' },
  {
    path: '/administrar/pantallas',
    name: 'Pantallas',
    icon: 'tablet',
    permission: 'manage_business',
  },
  { path: '/administrar/ajustes', name: 'Ajustes', icon: 'sliders', permission: 'manage_business' },
];

/** Los que caben en la barra de un celular. */
const PHONE_BUTTONS = 5;

@Component({
  selector: 'app-admin-layout',
  imports: [Icon, PlanNotice, PracticeStrip, RouterLink, RouterLinkActive, RouterOutlet, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './admin-layout.css',
  providers: [HeaderActions],
  template: `
    <nav aria-label="Administrar">
      <p>{{ session.business()?.name }}</p>
      @for (section of sections(); track section.path) {
        <a
          [routerLink]="section.path"
          class="key"
          routerLinkActive
          ariaCurrentWhenActive="page"
          [class.extra]="extras().includes(section)"
        >
          <al-icon [name]="section.icon" [size]="26" /> {{ section.name }}
        </a>
      }
      @if (extras().length > 0) {
        <button
          type="button"
          class="key more"
          [attr.aria-current]="inExtras() ? 'true' : null"
          (click)="showingMore.set(true)"
        >
          <al-icon name="grid" [size]="26" /> Más
        </button>
      }
    </nav>
    <a class="key home" routerLink="/"><al-icon name="back" [size]="26" /> Inicio</a>
    <div class="content">
      <app-practice-strip [practicing]="session.business()?.isPractice === true" />
      <main>
        <app-plan-notice />
        <router-outlet />
      </main>
    </div>
    @if (showingMore()) {
      <al-sheet heading="Más" (closed)="showingMore.set(false)">
        <div class="options">
          @for (section of extras(); track section.path) {
            <a class="button" [routerLink]="section.path" (click)="showingMore.set(false)">
              <al-icon [name]="section.icon" [size]="26" /> {{ section.name }}
            </a>
          }
        </div>
      </al-sheet>
    }
  `,
})
export class AdminLayout {
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly session = inject(Session);
  protected readonly sections = computed(() =>
    SECTIONS.filter((section) => this.session.can(section.permission)),
  );

  /** En celular, lo que no cabe en la barra va en "Más". */
  protected readonly extras = computed(() =>
    this.sections().length > PHONE_BUTTONS ? this.sections().slice(PHONE_BUTTONS - 1) : [],
  );
  protected readonly inExtras = computed(() =>
    this.extras().some((section) => this.url().startsWith(section.path)),
  );
  protected readonly showingMore = signal(false);
}
