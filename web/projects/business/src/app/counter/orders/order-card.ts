import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { formatMoney, formatTime, isActive, Order, OrderNumberPipe } from 'shared';
import { ItemPhoto } from '../../shop/item-photo';
import { minutesSince } from '../../shop/minutes';
import { pendingRequests } from '../../shop/requests';
import { ShopStore } from '../../shop/shop-store';
import { findPendingTransfers } from '../cash/pending-transfers';
import { isLate } from '../pickups/pickups';
import { nextStep, OrderStep, progressOf } from './open-orders';

const STEP_NAMES: Readonly<Record<OrderStep, string>> = {
  refund: 'Devolver',
  charge: 'Cobrar',
  'charge-deliver': 'Cobrar y entregar',
  deliver: 'Entregar',
  make: 'Ya está listo',
};

/** Un pedido de Abiertos: se reconoce por número, nombre y fotos. Se toca completo para verlo; aparte, lo que sigue. */
@Component({
  selector: 'app-order-card',
  imports: [ItemPhoto, OrderNumberPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './order-card.css',
  template: `
    <article [class.ready]="order().status === 'ready'">
      <button
        type="button"
        class="key open"
        [attr.aria-current]="selected() ? 'true' : null"
        (click)="opened.emit()"
      >
        <span class="hidden">
          Ver pedido {{ order() | orderNumber }} de {{ order().customerName || 'Sin nombre' }}
        </span>
      </button>
      <div class="inside">
        <header>
          <strong class="folio">{{ order() | orderNumber }}</strong>
          <span class="who">
            <b>{{ order().customerName || 'Sin nombre' }}</b>
            <small>{{ situation() }}</small>
          </span>
          @if (late()) {
            <span class="tag late">Tarde</span>
          }
        </header>
        <div class="summary">
          <ul>
            @for (item of photos(); track item.id) {
              <li>
                <app-item-photo [class.done]="item.doneAt !== null" [item]="item" />
                <span class="hidden">{{ item.productName }}</span>
              </li>
            }
            @if (more() > 0) {
              <li class="more">+{{ more() }}</li>
            }
          </ul>
          <p class="money">
            {{ money(order().total ?? 0) }}
            @if (balance() > 0) {
              <span class="tag due">
                {{ balance() === order().total ? 'Falta cobrar' : 'Debe ' + money(balance()) }}
              </span>
            } @else if (balance() < 0) {
              <span class="tag due">Devuelve {{ money(-balance()) }}</span>
            } @else if (toReview()) {
              <span class="tag due">Revisa la transferencia</span>
            } @else {
              <span class="tag">Pagado</span>
            }
          </p>
        </div>
        @if (step(); as next) {
          <button
            type="button"
            class="button next"
            [class.button-primary]="next === 'deliver' || next === 'charge-deliver'"
            [disabled]="busy()"
            (click)="advanced.emit(next)"
          >
            {{ stepNames[next] }}
          </button>
        }
      </div>
    </article>
  `,
})
export class OrderCard {
  readonly order = input.required<Order>();
  readonly busy = input(false);

  /** El que se está viendo a un lado. */
  readonly selected = input(false);
  readonly opened = output();
  readonly advanced = output<OrderStep>();

  private readonly shop = inject(ShopStore);
  protected readonly money = formatMoney;

  protected readonly balance = computed(() => this.order().balance ?? 0);
  protected readonly toReview = computed(() => findPendingTransfers([this.order()]).length > 0);
  private readonly items = computed(() => {
    const active = this.order().items.filter(isActive);
    return active.length > 0 ? active : this.order().items;
  });
  protected readonly photos = computed(() =>
    this.items().slice(0, this.items().length > 4 ? 3 : 4),
  );
  protected readonly more = computed(() => this.items().length - this.photos().length);
  private readonly minutes = computed(() => minutesSince(this.order().createdAt, this.shop.time()));
  protected readonly late = computed(
    () =>
      this.order().status === 'open' &&
      isLate(this.order(), this.shop.state()?.business.lateMinutes ?? Infinity, this.shop.time()),
  );
  private readonly sinceReady = computed(() => {
    const readyAt = this.order().readyAt;
    const minutes = readyAt === null ? 0 : minutesSince(readyAt, this.shop.time());
    return minutes === 0 ? 'ahora mismo' : `hace ${String(minutes)} min`;
  });
  protected readonly situation = computed(() => {
    const order = this.order();
    switch (order.status) {
      case 'ready':
        // Aunque pidió el aviso, su teléfono no lo recibió: hay que llamarlo por su nombre.
        return order.noticeFailed ? 'Listo · No le llegó el aviso' : `Listo ${this.sinceReady()}`;
      case 'delivered':
        return 'Ya se entregó';
      case 'cancelled':
        return 'Cancelado';
      case 'open': {
        if (pendingRequests([order]).length > 0) {
          return 'El cliente pide algo más';
        }

        const { done, total } = progressOf(order);
        const when =
          order.promisedAt === null
            ? `${String(this.minutes())} min`
            : `App, para las ${formatTime(order.promisedAt, this.shop.state()?.business.timezone ?? 'UTC')}`;
        return `${when} · ${String(done)} de ${String(total)} listos`;
      }
    }
  });

  /** Sin internet, la pantalla de Cocina no se entera: se marca aquí. */
  private readonly marksHere = computed(
    () => (!this.shop.hasKitchen() || !this.shop.online()) && this.shop.can('prepare'),
  );
  protected readonly step = computed(() => nextStep(this.order(), this.marksHere()));
  protected readonly stepNames = STEP_NAMES;
}
