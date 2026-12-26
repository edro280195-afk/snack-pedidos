import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Icon, IconName } from 'shared';
import { Permission } from '../api/types';
import { Session } from '../session/session';

interface Section {
  readonly path: string;
  readonly name: string;
  readonly icon: IconName;
  readonly permission: Permission;
}

const SECTIONS: readonly Section[] = [
  { path: '/administrar/menu', name: 'Menú', icon: 'chips', permission: 'manage_operation' },
  { path: '/administrar/cortes', name: 'Cortes', icon: 'cash', permission: 'see_reports' },
  {
    path: '/administrar/personal',
    name: 'Personal',
    icon: 'people',
    permission: 'manage_business',
  },
  {
    path: '/administrar/pantallas',
    name: 'Pantallas',
    icon: 'tablet',
    permission: 'manage_business',
  },
  { path: '/administrar/ajustes', name: 'Ajustes', icon: 'sliders', permission: 'manage_business' },
];

@Component({
  selector: 'app-admin-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './admin-layout.css',
  template: `
    <nav aria-label="Administrar">
      <p>{{ session.business()?.name }}</p>
      @for (section of sections(); track section.path) {
        <a [routerLink]="section.path" routerLinkActive="active" ariaCurrentWhenActive="page">
          <al-icon [name]="section.icon" [size]="26" /> {{ section.name }}
        </a>
      }
    </nav>
    <a class="home" routerLink="/"><al-icon name="back" [size]="26" /> Inicio</a>
    <main><router-outlet /></main>
  `,
})
export class AdminLayout {
  protected readonly session = inject(Session);
  protected readonly sections = computed(() =>
    SECTIONS.filter((section) => this.session.can(section.permission)),
  );
}
