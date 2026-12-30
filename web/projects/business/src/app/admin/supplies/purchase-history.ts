import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { formatDateTime, formatMoney } from 'shared';
import { PurchasePage, PurchaseRecord } from '../../api/types';
import { Session } from '../../session/session';
import { describePurchase } from '../../supplies/quantity';
import { Action } from '../../ui/action';
import { ProblemNote } from '../../ui/problem-note';
import { SuppliesStore } from './supplies-store';

/** Lo que ya se compró, de lo más nuevo a lo más viejo. */
@Component({
  selector: 'app-purchase-history',
  imports: [ProblemNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './supplies.css'],
  styles: `
    .row {
      min-height: 0;
    }

    .button {
      margin-top: 14px;
    }
  `,
  template: `
    @if (rows().length > 0) {
      <h2 class="title">Compras anteriores</h2>
      <ul class="list">
        @for (row of rows(); track row.id) {
          <li class="row">
            <div>
              <strong>{{ row.title }}</strong>
              <p>{{ row.lines }}</p>
              <p class="soft">{{ row.detail }}</p>
            </div>
            <span class="amount">{{ row.total }}</span>
          </li>
        }
      </ul>
    }
    <app-problem-note [message]="action.problem()" />
    @if (hasMore()) {
      <button type="button" class="button" [disabled]="action.busy()" (click)="showMore()">
        Ver más
      </button>
    }
  `,
})
export class PurchaseHistory {
  private readonly http = inject(HttpClient);
  private readonly store = inject(SuppliesStore);
  private readonly timezone = inject(Session).business()?.timezone ?? 'UTC';
  private readonly purchases = signal<readonly PurchaseRecord[]>([]);
  protected readonly action = new Action();
  protected readonly hasMore = signal(false);
  protected readonly rows = computed(() =>
    this.purchases().map((purchase) => ({
      id: purchase.id,
      title: purchase.supplier ?? 'Compra de insumos',
      lines: purchase.lines
        .flatMap(({ supplyId, quantity }) => {
          const supply = this.store.supply(supplyId);
          return supply ? [`${supply.name}, ${describePurchase(supply, quantity)}`] : [];
        })
        .join('; '),
      detail: [
        purchase.person,
        formatDateTime(purchase.at, this.timezone),
        purchase.paidFromDrawer ? 'pagada con la caja' : 'pagada aparte',
        ...describeDifference(purchase),
      ].join(', '),
      total: formatMoney(purchase.total),
    })),
  );

  constructor() {
    effect(() => {
      this.store.purchasesSaved();
      untracked(() => void this.action.run(() => this.read([])));
    });
  }

  protected async showMore(): Promise<void> {
    await this.action.run(() => this.read(this.purchases()));
  }

  private async read(shown: readonly PurchaseRecord[]): Promise<void> {
    const last = shown.at(-1);
    const page = await firstValueFrom(
      this.http.get<PurchasePage>('/api/admin/purchases', {
        params: last ? { before: last.at } : {},
      }),
    );
    this.purchases.set([...shown, ...page.purchases]);
    this.hasMore.set(page.hasMore);
  }
}

/** Cuando lo que salió de la caja no fue lo que costó, y nadie lo ajustó. */
function describeDifference({ difference, awaitsReturn }: PurchaseRecord): readonly string[] {
  if (difference > 0) {
    const amount = formatMoney(difference);
    return [awaitsReturn ? `faltan ${amount} por regresar` : `no regresaron ${amount}`];
  }

  return difference < 0 ? [`${formatMoney(-difference)} con otro dinero`] : [];
}
