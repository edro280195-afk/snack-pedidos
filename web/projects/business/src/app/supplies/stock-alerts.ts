import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Icon, StockAlert } from 'shared';
import { Action } from '../ui/action';
import { Notices } from '../ui/notices';
import { ProblemNote } from '../ui/problem-note';
import { SupplyToCount } from './count-form';
import { describeStock, formatEstimate } from './quantity';
import { SuppliesApi } from './supplies-api';

interface ProductName {
  readonly id: string;
  readonly name: string;
}

/** "Quedan unas 8 piezas. ¿Es cierto?" La app calcula; la persona decide. */
@Component({
  selector: 'app-stock-alerts',
  imports: [Icon, ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    ul {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr));
      gap: 14px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: grid;
      gap: 12px;
      align-content: start;
      padding: 18px;
      border-radius: var(--radius-l);
      background: var(--elote);
      color: var(--tinta);
    }

    h3 {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 24px;
      overflow-wrap: anywhere;
    }

    p {
      font-size: 19px;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }

    .button {
      flex: 1 1 auto;
      padding: 0 10px;
      background: var(--blanco);
    }

    .yes {
      background: var(--tinta);
      color: var(--blanco);
    }

    .sold-out {
      display: grid;
      gap: 10px;
      padding-top: 12px;
      border-top: 2px solid var(--tinta);
    }

    app-problem-note {
      display: block;
      margin-bottom: 14px;
    }

    app-problem-note:empty {
      display: none;
    }
  `,
  template: `
    <app-problem-note [message]="action.problem()" />
    <ul>
      @for (entry of entries(); track entry.alert.id) {
        <li>
          <h3><al-icon name="warning" [size]="24" /> {{ entry.alert.name }}</h3>
          <div>
            <p>
              <strong>{{ entry.text }}</strong> ¿Es cierto?
            </p>
            @if (entry.reserved) {
              <p>Los pedidos pendientes usarán {{ entry.reserved }}.</p>
            }
          </div>
          <div class="actions">
            <button
              type="button"
              class="button yes"
              [disabled]="action.busy()"
              (click)="answer(entry.alert, 'buy')"
            >
              Sí, comprar
            </button>
            <button
              type="button"
              class="button"
              [disabled]="action.busy()"
              (click)="count.emit(toCount(entry.alert))"
            >
              Contar
            </button>
            <button
              type="button"
              class="button"
              [disabled]="action.busy()"
              (click)="answer(entry.alert, 'later')"
            >
              Después
            </button>
          </div>
          @if (entry.products.length > 0) {
            <div class="sold-out">
              <p>¿Marcar agotado?</p>
              <div class="actions">
                @for (product of entry.products; track product.id) {
                  <button type="button" class="button" (click)="soldOut.emit(product.id)">
                    {{ product.name }}
                  </button>
                }
              </div>
            </div>
          }
        </li>
      }
    </ul>
  `,
})
export class StockAlerts {
  readonly alerts = input.required<readonly StockAlert[]>();

  /** Lo que hoy se está vendiendo. */
  readonly products = input.required<readonly ProductName[]>();
  readonly count = output<SupplyToCount>();
  readonly soldOut = output<string>();
  readonly answered = output();

  private readonly api = inject(SuppliesApi);
  private readonly notices = inject(Notices);
  protected readonly action = new Action();

  /** Se quitan al contestar, sin esperar a que la API mande la lista nueva. */
  private readonly gone = signal<ReadonlySet<string>>(new Set());
  protected readonly entries = computed(() =>
    this.alerts()
      .filter((alert) => !this.gone().has(alert.id))
      .map((alert) => ({
        alert,
        text: textOf(alert),
        reserved: alert.reserved > 0 ? formatEstimate(alert.reserved, alert.unit) : null,
        products: this.products().filter((product) => alert.productIds.includes(product.id)),
      })),
  );

  protected toCount({ supplyId, ...alert }: StockAlert): SupplyToCount {
    return { ...alert, id: supplyId };
  }

  protected async answer(alert: StockAlert, answer: 'buy' | 'later'): Promise<void> {
    if (await this.action.run(() => this.api.answer(alert.id, answer))) {
      this.gone.update((gone) => new Set(gone).add(alert.id));
      this.notices.show(
        answer === 'buy' ? 'Está en la lista de compras' : 'Te preguntamos el próximo día',
      );
    }

    // También si no se pudo: quizá alguien más ya lo contestó.
    this.answered.emit();
  }
}

function textOf(alert: StockAlert): string {
  if (alert.estimated <= 0) {
    return 'Parece que ya no hay.';
  }

  const stock = describeStock(alert, alert.estimated);
  const about = alert.unit === 'piece' ? 'unas' : 'unos';
  return stock.startsWith('1 ') ? `Queda como ${stock}.` : `Quedan ${about} ${stock}.`;
}
