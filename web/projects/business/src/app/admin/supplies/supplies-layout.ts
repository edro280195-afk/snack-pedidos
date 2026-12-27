import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SuppliesStore } from './supplies-store';

@Component({
  selector: 'app-supplies-layout',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  styles: `
    header {
      display: grid;
      gap: 16px;
    }

    nav {
      display: flex;
      gap: 8px;
      margin: 0 -16px;
      padding: 4px 16px;
      overflow-x: auto;
      scrollbar-width: none;
    }

    a {
      flex: none;
      padding: 0 20px;
    }

    .active {
      background: var(--tinta);
      color: var(--blanco);
    }

    @media (max-width: 599px) {
      nav {
        gap: 6px;
      }

      a {
        padding: 0 14px;
      }
    }
  `,
  template: `
    <header>
      <h1>Insumos</h1>
      <nav aria-label="Insumos">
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
    </header>
    @if (store.failed()) {
      <p>No pudimos cargar tus insumos.</p>
      <button type="button" class="button" (click)="store.reload()">Reintentar</button>
    } @else if (!store.loaded()) {
      <p>Cargando…</p>
    } @else {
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
