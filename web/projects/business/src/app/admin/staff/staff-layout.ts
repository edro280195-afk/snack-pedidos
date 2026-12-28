import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Session } from '../../session/session';
import { PageHeader } from '../../ui/page-header';

/** Las personas solo las ve el dueño. Los turnos y las asistencias, también el encargado. */
@Component({
  selector: 'app-staff-layout',
  imports: [PageHeader, RouterLink, RouterLinkActive, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', '../tabs.css'],
  template: `
    <app-page-header heading="Personal" />
    <nav class="tabs" aria-label="Personal">
      @for (tab of tabs(); track tab.path) {
        <a
          class="button"
          [routerLink]="tab.path"
          queryParamsHandling="merge"
          routerLinkActive="active"
          ariaCurrentWhenActive="page"
          [routerLinkActiveOptions]="{
            paths: 'exact',
            queryParams: 'ignored',
            matrixParams: 'ignored',
            fragment: 'ignored',
          }"
        >
          {{ tab.name }}
        </a>
      }
    </nav>
    <router-outlet />
  `,
})
export class StaffLayout {
  private readonly session = inject(Session);
  protected readonly tabs = computed(() => [
    ...(this.session.can('manage_business')
      ? [{ path: '/administrar/personal', name: 'Personas' }]
      : []),
    { path: '/administrar/personal/turnos', name: 'Turnos' },
    { path: '/administrar/personal/asistencias', name: 'Asistencias' },
  ]);
}
