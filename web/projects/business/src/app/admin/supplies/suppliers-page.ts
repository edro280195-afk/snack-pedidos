import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { formatMoney, Icon, Sheet } from 'shared';
import { AdminSupplier } from '../../api/types';
import { Session } from '../../session/session';
import { pricedBy } from '../../supplies/quantity';
import { HeaderAction } from '../../ui/header-action';
import { SupplierForm } from './supplier-form';
import { describeVisits, todayText, weekdayIn } from './supplier-texts';
import { SuppliesStore } from './supplies-store';

@Component({
  selector: 'app-suppliers-page',
  imports: [HeaderAction, Icon, Sheet, SupplierForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './supplies.css'],
  styles: `
    .line {
      display: block;
    }
  `,
  template: `
    @for (group of groups(); track group.title) {
      <section>
        <div class="title">
          <h2>{{ group.title }}</h2>
        </div>
        <ul class="list pairs">
          @for (row of group.rows; track row.supplier.id) {
            <li>
              <button type="button" class="row key" (click)="open.set({ supplier: row.supplier })">
                <span class="main">
                  <strong>{{ row.supplier.name }}</strong>
                  <span class="soft">{{ row.detail }}</span>
                  @if (row.sells) {
                    <span class="soft line">{{ row.sells }}</span>
                  }
                  @if (row.supplier.note) {
                    <span class="soft line">{{ row.supplier.note }}</span>
                  }
                </span>
                @if (row.today) {
                  <span class="tag attention">{{ row.today }}</span>
                }
              </button>
            </li>
          }
        </ul>
      </section>
    } @empty {
      <div class="start">
        <al-icon name="truck" [size]="72" />
        <h2>¿Dónde compras?</h2>
        <p>Guarda a quien te surte y las tiendas a donde vas: sus días y a cómo te venden.</p>
      </div>
    }
    @if (removed().length > 0) {
      <details>
        <summary class="button">Ya no les compras <al-icon name="next" [size]="20" /></summary>
        <div class="actions">
          @for (supplier of removed(); track supplier.id) {
            <button type="button" class="button" (click)="open.set({ supplier })">
              {{ supplier.name }}
            </button>
          }
        </div>
      </details>
    }
    <button
      *appHeaderAction
      type="button"
      class="button button-primary main-action"
      (click)="open.set({ supplier: null })"
    >
      <al-icon name="plus" [size]="22" />
      <span>Agregar <span class="phone-hidden">proveedor</span></span>
    </button>
    @if (open(); as sheet) {
      <al-sheet [heading]="sheet.supplier?.name ?? 'Agregar proveedor'" (closed)="open.set(null)">
        <app-supplier-form [supplier]="sheet.supplier" (finished)="open.set(null)" />
      </al-sheet>
    }
  `,
})
export class SuppliersPage {
  private readonly store = inject(SuppliesStore);
  private readonly today = weekdayIn(inject(Session).business()?.timezone ?? 'UTC', new Date());
  protected readonly open = signal<{ readonly supplier: AdminSupplier | null } | null>(null);
  protected readonly groups = computed(() => {
    const rows = this.store.suppliers().map((supplier) => ({
      supplier,
      detail: [describeVisits(supplier), supplier.address, supplier.contactName, supplier.phone]
        .filter(Boolean)
        .join('. '),
      sells: this.describeSupplies(supplier),
      today: supplier.visitDays.includes(this.today) ? todayText(supplier) : null,
    }));
    return [
      { title: 'Vienen a tu negocio', kind: 'visits' },
      { title: 'Tiendas a donde vas', kind: 'store' },
    ]
      .map(({ title, kind }) => ({
        title,
        rows: rows.filter(({ supplier }) => supplier.kind === kind),
      }))
      .filter((group) => group.rows.length > 0);
  });
  protected readonly removed = computed(() =>
    this.store.content().suppliers.filter((supplier) => !supplier.active),
  );

  /** "Queso, $420 por bolsa; Crema". */
  private describeSupplies(supplier: AdminSupplier): string {
    return supplier.supplies
      .flatMap(({ supplyId, lastPrice }) => {
        const supply = this.store.supply(supplyId);
        if (!supply?.active) {
          return [];
        }

        return lastPrice === null
          ? [supply.name]
          : [`${supply.name}, ${formatMoney(lastPrice)} ${pricedBy(supply)}`];
      })
      .join('; ');
  }
}
