import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatMoney, isActive, Order, OrderNumberPipe } from 'shared';
import { ItemPhoto } from '../../shop/item-photo';
import { minutesSince } from '../../shop/minutes';
import { pendingRequests } from '../../shop/requests';
import { ShopStore } from '../../shop/shop-store';
import { findPendingTransfers } from '../cash/pending-transfers';
import { nextStep, OrderStep, progressOf } from './open-orders';

const STEP_NAMES: Readonly<Record<OrderStep, string>> = {
  refund: 'Devolver',
  charge: 'Cobrar',
  'charge-deliver': 'Cobrar y entregar',
  deliver: 'Entregar',
  make: 'Ya está listo',
};

/** Un pedido de Abiertos: se reconoce por número, nombre y fotos. */
@Component({
  selector: 'app-order-card',
  imports: [ItemPhoto, OrderNumberPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './order-card.css',
  template: `
    <article [class.ready]="order().status === 'ready'">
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
        <span>{{ money(order().total ?? 0) }}</span>
        @if (balance() > 0) {
          <span class="tag due">Falta cobrar {{ money(balance()) }}</span>
        } @else if (balance() < 0) {
          <span class="tag due">Devuelve {{ money(-balance()) }}</span>
        } @else if (toReview()) {
          <span class="tag due">Revisa la transferencia</span>
        } @else {
          <span class="tag">Pagado</span>
        }
      </p>
      <div class="actions">
        <button type="button" class="button" (click)="opened.emit()">Ver pedido</button>
        @if (canEdit()) {
          <a class="button" [routerLink]="['/mostrador/editar', order().id]">Editar</a>
        }
        @if (step(); as next) {
          <button
            type="button"
            class="button"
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
    this.items().slice(0, this.items().length > 5 ? 4 : 5),
  );
  protected readonly more = computed(() => this.items().length - this.photos().length);
  private readonly minutes = computed(() => minutesSince(this.order().createdAt, this.shop.time()));
  protected readonly late = computed(
    () =>
      this.order().status === 'open' &&
      this.minutes() >= (this.shop.state()?.business.lateMinutes ?? Infinity),
  );
  protected readonly situation = computed(() => {
    const order = this.order();
    switch (order.status) {
      case 'ready':
        // Aunque pidió el aviso, su teléfono no lo recibió: hay que llamarlo por su nombre.
        return order.noticeFailed ? 'Listo · No le llegó el aviso' : 'Listo para entregar';
      case 'delivered':
        return 'Ya se entregó';
      case 'cancelled':
        return 'Cancelado';
      case 'open': {
        if (pendingRequests([order]).length > 0) {
          return 'El cliente pide algo más';
        }

        const { done, total } = progressOf(order);
        return `${String(this.minutes())} min · ${String(done)} de ${String(total)} listos`;
      }
    }
  });

  /** Sin internet, la pantalla de Cocina no se entera: se marca aquí. */
  private readonly marksHere = computed(
    () => (!this.shop.hasKitchen() || !this.shop.online()) && this.shop.can('prepare'),
  );
  protected readonly step = computed(() => nextStep(this.order(), this.marksHere()));
  protected readonly stepNames = STEP_NAMES;
  protected readonly canEdit = computed(
    () =>
      (this.order().status === 'open' || this.order().status === 'ready') &&
      this.shop.can('edit_orders'),
  );
}
