import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { describeOptions, formatTime, Icon, OrderItem, OrderNumberPipe, optionLabel } from 'shared';
import { ItemPhoto } from '../shop/item-photo';
import { isLate } from '../counter/pickups/pickups';
import { minutesSince } from '../shop/minutes';
import { ShopStore } from '../shop/shop-store';
import { LineMark, Ticket } from './tickets';

const MARK_NAMES: Readonly<Record<LineMark, string>> = {
  added: 'Agregado',
  changed: 'Cambió',
  cancelled: 'Cancelado',
};

/** Un pedido por preparar. Cada producto es un botón de lado a lado. */
@Component({
  selector: 'app-ticket-card',
  imports: [Icon, ItemPhoto, OrderNumberPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './ticket-card.css',
  template: `
    <article
      [attr.aria-label]="'Pedido ' + (order() | orderNumber)"
      [class.cancelled]="isCancelled()"
    >
      <header>
        <strong class="folio">{{ order() | orderNumber }}</strong>
        <b class="name">{{ order().customerName || 'Sin nombre' }}</b>
        @if (isCancelled()) {
          <span class="tag late">Cancelado</span>
        } @else {
          <span class="tag" [class.late]="late()">
            {{ when() }}{{ late() ? ' · Tarde' : '' }}
          </span>
        }
      </header>
      <ul>
        @for (line of ticket().lines; track line.item.id) {
          <li>
            @if (line.mark === 'cancelled') {
              <div class="line crossed">
                <app-item-photo [item]="line.item" />
                <span class="text">
                  @if (!isCancelled()) {
                    <span class="mark">{{ markNames[line.mark] }}</span>
                  }
                  <b>{{ line.item.productName }}</b>
                  @if (line.item.options.length > 0) {
                    <small>{{ describe(line.item.options) }}</small>
                  }
                </span>
                @if (!isCancelled()) {
                  <button
                    type="button"
                    class="button button-strong seen"
                    (click)="seen.emit([line.item])"
                  >
                    Enterado
                  </button>
                }
              </div>
            } @else {
              <button
                type="button"
                class="line"
                [class.done]="line.done"
                [class.fresh]="line.mark !== null"
                [attr.aria-pressed]="line.done"
                (click)="toggled.emit(line.item)"
              >
                <span class="box">
                  @if (line.done) {
                    <al-icon name="check" [size]="26" />
                  }
                </span>
                <span class="text">
                  @if (line.mark; as mark) {
                    <span class="mark">{{ markNames[mark] }}</span>
                  }
                  <b>{{ line.item.productName }}</b>
                  @if (line.mark === 'changed') {
                    <small class="before">Antes: {{ line.item.previousSummary }}</small>
                  }
                  @if (chosenOf(line.item); as chosen) {
                    <small>{{ chosen }}</small>
                  }
                  @for (name of withoutOf(line.item); track name) {
                    <small class="without"><al-icon name="without" [size]="22" /> {{ name }}</small>
                  }
                </span>
                <app-item-photo [item]="line.item" />
              </button>
            }
          </li>
        }
      </ul>
      @if (isCancelled()) {
        <button type="button" class="button button-strong seen all" (click)="seen.emit(items())">
          Enterado
        </button>
      }
    </article>
  `,
})
export class TicketCard {
  readonly ticket = input.required<Ticket>();
  readonly toggled = output<OrderItem>();
  readonly seen = output<readonly OrderItem[]>();

  private readonly shop = inject(ShopStore);
  protected readonly markNames = MARK_NAMES;
  protected readonly describe = describeOptions;

  protected readonly order = computed(() => this.ticket().order);
  protected readonly items = computed(() => this.ticket().lines.map((line) => line.item));
  protected readonly isCancelled = computed(() => this.order().status === 'cancelled');
  /** A quien ordenó en la app se le prometió una hora: esa es la que importa. */
  protected readonly when = computed(() => {
    const { promisedAt, createdAt } = this.order();
    return promisedAt === null
      ? `${String(minutesSince(createdAt, this.shop.time()))} min`
      : `Para las ${formatTime(promisedAt, this.shop.state()?.business.timezone ?? 'UTC')}`;
  });
  protected readonly late = computed(() =>
    isLate(this.order(), this.shop.state()?.business.lateMinutes ?? Infinity, this.shop.time()),
  );

  protected chosenOf(item: OrderItem): string {
    return item.options
      .filter((option) => option.kind !== 'remove')
      .map(optionLabel)
      .join(', ');
  }

  /** "Sin chile" va aparte y con icono: es donde más se equivocan. */
  protected withoutOf(item: OrderItem): readonly string[] {
    return item.options.filter((option) => option.kind === 'remove').map(optionLabel);
  }
}
