import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Icon, Sheet } from 'shared';
import { AdminSupply } from '../../api/types';
import { CountForm, SupplyToCount } from '../../supplies/count-form';
import { describeStock, formatQuantity } from '../../supplies/quantity';
import { StockAlerts } from '../../supplies/stock-alerts';
import { Action } from '../../ui/action';
import { HeaderAction } from '../../ui/header-action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { MenuStore } from '../menu/menu-store';
import { SuppliesStore } from './supplies-store';
import { SupplyForm } from './supply-form';
import { SupplySheet } from './supply-sheet';

type Open =
  | { readonly kind: 'new' }
  | { readonly kind: 'supply'; readonly id: string }
  | { readonly kind: 'count'; readonly supply: SupplyToCount };

const LEVELS = { out: 'Se acabó', low: 'Queda poco' } as const;

/** Existencias: primero lo que hay que contestar y luego todo lo que se usa. */
@Component({
  selector: 'app-stock-page',
  imports: [
    CountForm,
    HeaderAction,
    Icon,
    ProblemNote,
    Sheet,
    StockAlerts,
    SupplyForm,
    SupplySheet,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './supplies.css'],
  template: `
    @if (store.content().alerts.length > 0) {
      <app-stock-alerts
        class="alerts"
        [alerts]="store.content().alerts"
        [products]="onSale()"
        (count)="open.set({ kind: 'count', supply: $event })"
        (soldOut)="markSoldOut($event)"
        (answered)="store.reload()"
      />
    }
    <app-problem-note [message]="action.problem()" />
    <ul class="list pairs stock">
      @for (row of rows(); track row.supply.id) {
        <li>
          <button
            type="button"
            class="row key"
            (click)="open.set({ kind: 'supply', id: row.supply.id })"
          >
            <span class="main">
              <strong>{{ row.supply.name }}</strong>
              <span class="soft">{{ row.minimum }}</span>
            </span>
            <span class="amount">{{ row.stock }}</span>
            @if (row.level) {
              <span class="tag attention">{{ row.level }}</span>
            }
          </button>
        </li>
      } @empty {
        <li class="start">
          <al-icon name="box" [size]="72" />
          <h2>¿Qué usas para preparar?</h2>
          <p>Agrega vasos, queso, crema… Te avisamos antes de que se acaben.</p>
        </li>
      }
    </ul>
    @if (removed().length > 0) {
      <details>
        <summary class="button">Ya no se usan <al-icon name="next" [size]="20" /></summary>
        <div class="actions">
          @for (supply of removed(); track supply.id) {
            <button
              type="button"
              class="button"
              (click)="open.set({ kind: 'supply', id: supply.id })"
            >
              {{ supply.name }}
            </button>
          }
        </div>
      </details>
    }
    <button
      *appHeaderAction
      type="button"
      class="button button-primary main-action"
      (click)="open.set({ kind: 'new' })"
    >
      <al-icon name="plus" [size]="22" />
      <span>Agregar <span class="phone-hidden">insumo</span></span>
    </button>

    @if (open(); as sheet) {
      @switch (sheet.kind) {
        @case ('new') {
          <al-sheet heading="Agregar insumo" (closed)="open.set(null)">
            <app-supply-form [supply]="null" (finished)="open.set(null)" />
          </al-sheet>
        }
        @case ('count') {
          <al-sheet [heading]="sheet.supply.name" (closed)="onCounted()">
            <app-count-form [supply]="sheet.supply" (finished)="onCounted()" />
          </al-sheet>
        }
        @case ('supply') {
          @if (opened(); as supply) {
            @if (supply.active) {
              <app-supply-sheet [supply]="supply" (closed)="open.set(null)" />
            } @else {
              <al-sheet [heading]="supply.name" (closed)="open.set(null)">
                <app-supply-form [supply]="supply" (finished)="open.set(null)" />
              </al-sheet>
            }
          }
        }
      }
    }
  `,
})
export class StockPage {
  private readonly menu = inject(MenuStore);
  private readonly notices = inject(Notices);
  protected readonly store = inject(SuppliesStore);
  protected readonly action = new Action();
  protected readonly open = signal<Open | null>(null);

  protected readonly rows = computed(() => this.store.supplies().map(describe));
  protected readonly removed = computed(() =>
    this.store.content().supplies.filter((supply) => !supply.active),
  );
  protected readonly onSale = computed(() =>
    this.menu
      .sections()
      .flatMap((section) => section.products)
      .filter((product) => product.available),
  );
  protected readonly opened = computed(() => {
    const open = this.open();
    return open?.kind === 'supply' ? this.store.supply(open.id) : undefined;
  });

  /** También al cerrar sin contestar si se compra: el conteo ya se guardó. */
  protected onCounted(): void {
    this.open.set(null);
    this.store.reload();
  }

  protected async markSoldOut(productId: string): Promise<void> {
    if (await this.action.run(() => this.menu.setAvailable(productId, false))) {
      this.notices.show('Marcado agotado');
    }
  }
}

function describe(supply: AdminSupply) {
  return {
    supply,
    stock: describeStock(supply, supply.estimated),
    minimum:
      supply.minStock > 0
        ? `Avisa en ${formatQuantity(supply.minStock, supply.unit)}`
        : 'Avisa cuando se acabe',
    level: supply.level && LEVELS[supply.level],
  };
}
