import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { Icon, Sheet } from 'shared';
import { ShelfSupply } from '../api/types';
import { ShopStore } from '../shop/shop-store';
import { Action } from '../ui/action';
import { ProblemNote } from '../ui/problem-note';
import { CountForm, SupplyToCount } from './count-form';
import { describeStock } from './quantity';
import { StockAlerts } from './stock-alerts';
import { SuppliesApi } from './supplies-api';

/** Los insumos desde el mostrador o la cocina: contestar avisos y contar lo que sea. */
@Component({
  selector: 'app-supplies-sheet',
  imports: [CountForm, Icon, ProblemNote, Sheet, StockAlerts],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    h3 {
      margin: 26px 0 12px;
      font-size: 24px;
    }

    ul {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr));
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li button {
      display: block;
      width: 100%;
      min-height: 72px;
      padding: 10px 16px;
      border-radius: var(--radius-m);
      background: var(--agua-suave);
      text-align: left;
    }

    li strong {
      display: block;
      font-size: 19px;
      overflow-wrap: anywhere;
    }

    .back {
      margin-bottom: 16px;
    }
  `,
  template: `
    <al-sheet
      [wide]="counting() === null"
      [heading]="counting()?.name ?? 'Insumos'"
      (closed)="closed.emit()"
    >
      @if (counting(); as supply) {
        <button type="button" class="button back" (click)="counting.set(null)">
          <al-icon name="back" [size]="22" /> Regresar
        </button>
        <app-count-form [supply]="supply" (finished)="onCounted()" />
      } @else if (shop.unconfirmed()) {
        <p>{{ shop.online() ? 'Primero pon tu PIN otra vez.' : 'Se cuentan con internet.' }}</p>
      } @else {
        <app-problem-note [message]="action.problem()" />
        @if (alerts().length > 0) {
          <app-stock-alerts
            [alerts]="alerts()"
            [products]="products()"
            (count)="counting.set($event)"
            (soldOut)="markSoldOut($event)"
          />
        }
        @if (others(); as all) {
          @if (all.length > 0) {
            <h3>{{ alerts().length > 0 ? 'Contar otro' : '¿Qué vas a contar?' }}</h3>
            <ul>
              @for (supply of all; track supply.id) {
                <li>
                  <button type="button" (click)="counting.set(supply)">
                    <strong>{{ supply.name }}</strong> Aprox. {{ stockOf(supply) }}
                  </button>
                </li>
              }
            </ul>
          } @else if (alerts().length === 0) {
            <p>
              Todavía no hay insumos. Los agrega {{ shop.whoCan('manage_operation') }} en
              Administración.
            </p>
          }
        } @else if (action.busy()) {
          <p>Cargando…</p>
        }
      }
    </al-sheet>
  `,
})
export class SuppliesSheet implements OnInit {
  readonly closed = output();

  private readonly api = inject(SuppliesApi);
  protected readonly shop = inject(ShopStore);
  protected readonly action = new Action();
  protected readonly counting = signal<SupplyToCount | null>(null);
  private readonly supplies = signal<readonly ShelfSupply[] | null>(null);
  protected readonly alerts = computed(() => this.shop.state()?.stockAlerts ?? []);

  /** Lo que tiene aviso ya se puede contar desde ahí. */
  protected readonly others = computed(() => {
    const asked = new Set(this.alerts().map((alert) => alert.supplyId));
    return this.supplies()?.filter((supply) => !asked.has(supply.id)) ?? null;
  });
  protected readonly products = computed(() =>
    (this.shop.catalog()?.products ?? []).filter((product) => product.available),
  );

  ngOnInit(): void {
    void this.load();
  }

  protected stockOf(supply: ShelfSupply): string {
    return describeStock(supply, supply.estimated);
  }

  protected onCounted(): void {
    this.counting.set(null);
    void this.load();
  }

  protected async markSoldOut(productId: string): Promise<void> {
    await this.action.run(async () => {
      await this.shop.send({
        type: 'product.setAvailable',
        payload: { productId, available: false },
      });
    });
  }

  private async load(): Promise<void> {
    if (!this.shop.unconfirmed()) {
      await this.action.run(async () => {
        this.supplies.set((await this.api.readShelf()).supplies);
      });
    }
  }
}
