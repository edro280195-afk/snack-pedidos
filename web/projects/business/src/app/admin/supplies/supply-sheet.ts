import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { formatDateTime, Icon, Sheet } from 'shared';
import { AdminSupply, SupplyHistory, SupplyHistoryEntry } from '../../api/types';
import { Session } from '../../session/session';
import { CountForm } from '../../supplies/count-form';
import { describePurchase, describeStock, formatEstimate } from '../../supplies/quantity';
import { SuppliesStore } from './supplies-store';
import { SupplyForm } from './supply-form';

/** Un insumo: cuánto queda, por qué, y contarlo o cambiarlo. */
@Component({
  selector: 'app-supply-sheet',
  imports: [CountForm, Icon, Sheet, SupplyForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../admin-page.css',
  styles: `
    .stock {
      font: 400 34px/1.1 var(--font-display);
    }

    .actions .button {
      flex: 1 1 140px;
    }

    dl {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 8px 16px;
      margin: 0;
    }

    dd {
      margin: 0;
      font-weight: 700;
      text-align: right;
    }

    h3 {
      font-size: 22px;
    }

    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      padding: 10px 0;
      border-bottom: 2px solid var(--agua-suave);
    }

    li strong {
      display: block;
    }
  `,
  template: `
    <al-sheet [heading]="supply().name" (closed)="closed.emit()">
      @switch (mode()) {
        @case ('count') {
          <app-count-form [supply]="supply()" (finished)="onCounted()" />
        }
        @case ('edit') {
          <app-supply-form [supply]="supply()" (finished)="closed.emit()" />
        }
        @default {
          <div class="stack">
            <div>
              <p>Quedan aproximadamente</p>
              <p class="stock">{{ stock() }}</p>
            </div>
            <div class="actions">
              <button type="button" class="button button-primary" (click)="mode.set('count')">
                Contar
              </button>
              <button type="button" class="button" (click)="mode.set('edit')">
                <al-icon name="edit" [size]="22" /> Editar
              </button>
            </div>
          </div>
          @if (movements(); as since) {
            <div class="stack">
              <h3>{{ since.title }}</h3>
              <dl>
                @for (row of since.rows; track row.name) {
                  <dt>{{ row.name }}</dt>
                  <dd>{{ row.quantity }}</dd>
                }
              </dl>
            </div>
            @if (since.entries.length > 0) {
              <div class="stack">
                <h3>Conteos y compras</h3>
                <ul>
                  @for (entry of since.entries; track entry.id) {
                    <li>
                      <strong>{{ entry.text }}</strong>
                      <span class="soft">{{ entry.detail }}</span>
                    </li>
                  }
                </ul>
              </div>
            }
          } @else if (history.error()) {
            <p class="stack">No pudimos cargar su historial.</p>
          }
        }
      }
    </al-sheet>
  `,
})
export class SupplySheet {
  readonly supply = input.required<AdminSupply>();

  readonly closed = output();

  private readonly store = inject(SuppliesStore);
  private readonly timezone = inject(Session).business()?.timezone ?? 'UTC';
  protected readonly mode = signal<'detail' | 'count' | 'edit'>('detail');
  protected readonly history = httpResource<SupplyHistory>(
    () => `/api/admin/supplies/${this.supply().id}/history`,
  );
  protected readonly stock = computed(() => describeStock(this.supply(), this.supply().estimated));
  protected readonly movements = computed(() => {
    const history = this.history.hasValue() ? this.history.value() : null;
    const { lastCountedAt, unit, reserved } = this.supply();
    return (
      history && {
        title: lastCountedAt
          ? `Desde el conteo del ${formatDateTime(lastCountedAt, this.timezone)}`
          : 'Desde que lo agregaste',
        rows: [
          { name: 'Comprado', quantity: formatEstimate(history.bought, unit) },
          { name: 'Usado en pedidos', quantity: formatEstimate(history.used, unit) },
          { name: 'Merma', quantity: formatEstimate(history.wasted, unit) },
          { name: 'Para pedidos pendientes', quantity: formatEstimate(reserved, unit) },
        ],
        entries: history.entries.map((entry) => this.describe(entry)),
      }
    );
  });

  protected onCounted(): void {
    this.store.reload();
    this.closed.emit();
  }

  private describe(entry: SupplyHistoryEntry) {
    const who = [entry.person, formatDateTime(entry.at, this.timezone)].filter(Boolean).join(', ');
    if (entry.kind === 'purchase') {
      return {
        id: entry.id,
        text: `Compra: ${describePurchase(this.supply(), entry.quantity)}`,
        detail: entry.supplier ? `${entry.supplier}. ${who}` : who,
      };
    }

    const difference = formatEstimate(Math.abs(entry.quantity), this.supply().unit);
    return {
      id: entry.id,
      text: entry.isFirst
        ? `Empezaste con ${difference}`
        : entry.quantity === 0
          ? 'Conteo: igual a lo esperado'
          : `Conteo: ${difference} ${entry.quantity < 0 ? 'menos' : 'más'} de lo esperado`,
      detail: who,
    };
  }
}
