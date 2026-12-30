import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { PageHeader } from '../../ui/page-header';
import { PendingPurchases } from './pending-purchases';
import { SuppliesStore } from './supplies-store';

@Component({
  selector: 'app-supplies-layout',
  imports: [PageHeader, PendingPurchases, RouterLink, RouterLinkActive, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', '../tabs.css'],
  template: `
    <app-page-header heading="Insumos" />
    <nav class="tabs" aria-label="Insumos">
      @for (tab of tabs(); track tab.path) {
        <a
          class="button"
          [routerLink]="tab.path"
          routerLinkActive="active"
          ariaCurrentWhenActive="page"
          [routerLinkActiveOptions]="{ exact: true }"
        >
          {{ tab.name }}
          @if (tab.count > 0) {
            <span class="tag attention">{{ tab.count }}</span>
          }
        </a>
      }
    </nav>
    @if (store.failed()) {
      <p>No pudimos cargar tus insumos.</p>
      <button type="button" class="button" (click)="store.reload()">Reintentar</button>
    } @else if (!store.loaded()) {
      <p>Cargando…</p>
    } @else {
      <app-pending-purchases />
      <router-outlet />
    }
  `,
})
export class SuppliesLayout {
  protected readonly store = inject(SuppliesStore);
  protected readonly tabs = computed(() => {
    const { alerts, shoppingList } = this.store.content();
    return [
      { path: '/administrar/insumos', name: 'Existencias', count: alerts.length },
      { path: '/administrar/insumos/cantidades', name: 'Cantidades', count: 0 },
      { path: '/administrar/insumos/compras', name: 'Compras', count: shoppingList.length },
      { path: '/administrar/insumos/proveedores', name: 'Proveedores', count: 0 },
    ];
  });
}
