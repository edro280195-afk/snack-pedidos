import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { formatMoney, Icon, Sheet } from 'shared';
import { AdminSupplier, AdminSupply, ShoppingItem } from '../../api/types';
import { Session } from '../../session/session';
import { describePurchase, pricedBy } from '../../supplies/quantity';
import { PurchaseDraft, PurchaseForm } from '../../supplies/purchase-form';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { ProblemNote } from '../../ui/problem-note';
import { PurchaseHistory } from './purchase-history';
import { ShoppingItemForm } from './shopping-item-form';
import { weekdayIn, whatsappLink } from './supplier-texts';
import { SuppliesStore } from './supplies-store';

type Open =
  | { readonly kind: 'item'; readonly supply: AdminSupply; readonly item: ShoppingItem | null }
  | { readonly kind: 'add' }
  | { readonly kind: 'purchase' };

/** La lista de compras por proveedor, y lo que ya se compró. */
@Component({
  selector: 'app-buying-page',
  imports: [Icon, ProblemNote, PurchaseForm, PurchaseHistory, Sheet, ShoppingItemForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './supplies.css', '../../supplies/chips.css'],
  styles: `
    .title h2 {
      flex: 1 1 auto;
    }

    .row {
      min-height: 72px;
    }

    .tools {
      margin-bottom: 28px;
    }

    .drawer-note {
      margin-bottom: 18px;
    }
  `,
  template: `
    @if (store.supplies().length === 0) {
      <p>Primero agrega tus insumos en Existencias.</p>
    } @else {
      @for (group of groups(); track group.id) {
        <section>
          <div class="title">
            <h2>{{ group.name }}</h2>
            @if (group.today) {
              <span class="tag attention">Hoy viene</span>
            }
            @if (group.whatsapp) {
              <a class="button" [href]="group.whatsapp" target="_blank" rel="noopener">
                <al-icon name="share" [size]="22" /> Pedir por WhatsApp
              </a>
            }
          </div>
          <ul class="list">
            @for (row of group.rows; track row.supply.id) {
              <li>
                <button
                  type="button"
                  class="row"
                  (click)="open.set({ kind: 'item', supply: row.supply, item: row.item })"
                >
                  <span class="main">
                    <strong>{{ row.supply.name }}</strong>
                    @if (row.price) {
                      <span class="soft">{{ row.price }}</span>
                    }
                  </span>
                  <span class="amount">{{ row.quantity ?? '¿Cuánto?' }}</span>
                </button>
              </li>
            }
          </ul>
        </section>
      } @empty {
        <p class="tools">Tu lista está vacía. Aquí llega lo que marques “Sí, comprar”.</p>
      }
      <div class="actions tools">
        @if (others().length > 0) {
          <button type="button" class="button" (click)="open.set({ kind: 'add' })">
            <al-icon name="plus" [size]="22" /> Agregar a la lista
          </button>
        }
        @if (groups().length > 0) {
          <button type="button" class="button" (click)="share()">
            <al-icon name="share" [size]="22" /> Compartir lista
          </button>
        }
      </div>
      <app-purchase-history />
      <button
        type="button"
        class="button button-primary main-action"
        (click)="open.set({ kind: 'purchase' })"
      >
        <al-icon name="box" [size]="22" /> Registrar compra
      </button>
    }

    @if (open(); as sheet) {
      @switch (sheet.kind) {
        @case ('add') {
          <al-sheet heading="Agregar a la lista" (closed)="open.set(null)">
            <div class="chips">
              @for (supply of others(); track supply.id) {
                <button
                  type="button"
                  (click)="open.set({ kind: 'item', supply: supply, item: null })"
                >
                  {{ supply.name }}
                </button>
              }
            </div>
          </al-sheet>
        }
        @case ('item') {
          <al-sheet [heading]="sheet.supply.name" (closed)="open.set(null)">
            <app-shopping-item-form
              [supply]="sheet.supply"
              [item]="sheet.item"
              (finished)="open.set(null)"
            />
          </al-sheet>
        }
        @case ('purchase') {
          <al-sheet [wide]="true" heading="Registrar compra" (closed)="open.set(null)">
            <p class="drawer-note">
              ¿La pagaste con dinero de la caja? Regístrala en Mostrador → Caja.
            </p>
            <app-problem-note [message]="action.problem()" />
            <app-purchase-form
              [shelf]="store.shelf()"
              button="Guardar"
              [saving]="action.busy()"
              (completed)="savePurchase($event)"
            />
          </al-sheet>
        }
      }
    }
  `,
})
export class BuyingPage {
  private readonly notices = inject(Notices);
  private readonly business = inject(Session).business();
  private readonly history = viewChild(PurchaseHistory);
  protected readonly store = inject(SuppliesStore);
  protected readonly action = new Action();
  protected readonly open = signal<Open | null>(null);

  /** Quien viene hoy va primero, y lo que no tiene proveedor, al final. */
  protected readonly groups = computed(() => {
    const today = weekdayIn(this.business?.timezone ?? 'UTC', new Date());
    const comesToday = (supplier: AdminSupplier): boolean => supplier.visitDays.includes(today);
    const suppliers = [...this.store.suppliers()].sort(
      (a, b) => Number(comesToday(b)) - Number(comesToday(a)),
    );
    const known = new Set(suppliers.map((supplier) => supplier.id));
    const items = this.store.content().shoppingList;
    return [
      ...suppliers.map((supplier) => {
        const rows = this.rowsOf(
          items.filter((item) => item.supplierId === supplier.id),
          supplier,
        );
        return {
          id: supplier.id,
          name: supplier.name,
          today: comesToday(supplier),
          whatsapp: supplier.phone && whatsappLink(supplier.phone, this.messageFor(rows)),
          rows,
        };
      }),
      {
        id: '',
        name: known.size > 0 ? 'Sin proveedor' : 'Por comprar',
        today: false,
        whatsapp: null,
        rows: this.rowsOf(
          items.filter((item) => item.supplierId === null || !known.has(item.supplierId)),
          null,
        ),
      },
    ].filter((group) => group.rows.length > 0);
  });
  protected readonly others = computed(() => {
    const listed = new Set(this.store.content().shoppingList.map((item) => item.supplyId));
    return this.store.supplies().filter((supply) => !listed.has(supply.id));
  });

  /** El menú para compartir del teléfono. Si no tiene, se copia. */
  protected async share(): Promise<void> {
    const text = this.groups()
      .map((group) => `${group.name}\n${linesOf(group.rows)}`)
      .join('\n\n');
    try {
      if ('share' in navigator) {
        await navigator.share({ title: 'Lista de compras', text });
      } else {
        await (navigator as Navigator).clipboard.writeText(text);
        this.notices.show('Lista copiada');
      }
    } catch (error: unknown) {
      const changedMind = error instanceof DOMException && error.name === 'AbortError';
      if (!changedMind) {
        this.notices.warn('No se pudo compartir la lista');
      }
    }
  }

  protected async savePurchase({ lines, supplier, total }: PurchaseDraft): Promise<void> {
    if (await this.action.run(() => this.store.savePurchase(lines, supplier?.id ?? null))) {
      this.open.set(null);
      this.notices.show(`Compra guardada: ${formatMoney(total)}`);
      void this.history()?.reload();
    }
  }

  private rowsOf(items: readonly ShoppingItem[], supplier: AdminSupplier | null) {
    return items.flatMap((item) => {
      const supply = this.store.supply(item.supplyId);
      const price = supplier?.supplies.find((sold) => sold.supplyId === item.supplyId)?.lastPrice;
      return supply
        ? [
            {
              supply,
              item,
              quantity: item.quantity === null ? null : describePurchase(supply, item.quantity),
              price: price ? `Último precio: ${formatMoney(price)} ${pricedBy(supply)}` : null,
            },
          ]
        : [];
    });
  }

  private messageFor(rows: readonly ListedSupply[]): string {
    return `Hola, soy de ${this.business?.name ?? ''}. Necesito:\n${linesOf(rows)}`;
  }
}

interface ListedSupply {
  readonly supply: AdminSupply;
  readonly quantity: string | null;
}

const linesOf = (rows: readonly ListedSupply[]): string =>
  rows
    .map(({ supply, quantity }) => `- ${supply.name}${quantity ? `: ${quantity}` : ''}`)
    .join('\n');
