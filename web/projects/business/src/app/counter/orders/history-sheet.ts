import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { formatTime, Order, OrderNumberPipe, Sheet } from 'shared';
import { OrderHistoryEntry } from '../../api/types';
import { ShopStore } from '../../shop/shop-store';

/** Quién hizo qué en un pedido, a qué hora y desde qué pantalla. */
@Component({
  selector: 'app-history-sheet',
  imports: [OrderNumberPipe, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    ol {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: grid;
      grid-template-columns: 96px 1fr;
      gap: 4px 12px;
      padding: 12px 0;
      border-top: 2px solid var(--agua-suave);
      line-height: 1.3;
      overflow-wrap: anywhere;
    }

    time {
      font-weight: 700;
    }

    small {
      grid-column: 2;
      color: var(--gris);
      font-size: 16px;
    }
  `,
  template: `
    <al-sheet [heading]="'Historial del ' + (order() | orderNumber)" (closed)="closed.emit()">
      @if (entries.hasValue()) {
        <ol>
          @for (entry of entries.value(); track entry.id) {
            <li>
              <time [attr.datetime]="entry.at">{{ time(entry.at) }}</time>
              <span>{{ entry.summary }}</span>
              <small>{{ whoOf(entry) }}</small>
            </li>
          }
        </ol>
      } @else if (entries.error()) {
        <p role="alert">No pudimos cargar el historial.</p>
        <button type="button" class="button" (click)="entries.reload()">Reintentar</button>
      } @else {
        <p role="status">Cargando…</p>
      }
    </al-sheet>
  `,
})
export class HistorySheet {
  readonly order = input.required<Order>();
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  protected readonly entries = httpResource<readonly OrderHistoryEntry[]>(
    () => `/api/device/orders/${this.order().id}/history`,
  );
  private readonly timezone = computed(() => this.shop.state()?.business.timezone ?? 'UTC');

  protected time(at: string): string {
    return formatTime(at, this.timezone());
  }

  /** Sin persona ni pantalla de la tienda, lo hizo el cliente desde su página. */
  protected whoOf(entry: OrderHistoryEntry): string {
    return (
      [entry.person, entry.device].filter((name) => name !== null).join(' · ') || 'Desde su celular'
    );
  }
}
