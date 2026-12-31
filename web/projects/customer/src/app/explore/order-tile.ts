import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon, OrderNumberPipe } from 'shared';
import { headlineOf } from '../order/headline';
import { MyOrder } from './my-orders';

/** Un pedido en curso, con lo único que importa: cuánto falta. */
@Component({
  selector: 'app-order-tile',
  imports: [Icon, OrderNumberPipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    a {
      display: flex;
      align-items: center;
      gap: 16px;
      min-height: 88px;
      padding: 12px 18px;
      border-radius: var(--radius-l);
      color: inherit;
      text-align: left;
      text-decoration: none;
    }

    .ready {
      --face: var(--limon);
      --edge: var(--canto-limon);
    }

    .number {
      font: 400 38px/1 var(--font-display);
      text-align: center;
    }

    small {
      display: block;
      font: 600 16px/1.2 var(--font-text);
    }

    div {
      flex: 1;
      min-width: 0;
    }

    strong {
      display: block;
      font-size: 20px;
      line-height: 1.2;
    }

    p {
      overflow-wrap: anywhere;
    }
  `,
  template: `
    <a
      class="key"
      [class.ready]="mine().order?.status === 'ready'"
      [routerLink]="['/', mine().business, 'p', mine().token]"
    >
      <div>
        <strong>{{ headline() }}</strong>
        <p>{{ mine().storeName }}</p>
      </div>
      @if (mine().order; as order) {
        <span class="number"><small>Pedido</small> {{ order | orderNumber }}</span>
      }
      <al-icon name="next" [size]="24" />
    </a>
  `,
})
export class OrderTile {
  readonly mine = input.required<MyOrder>();
  protected readonly headline = computed(() => {
    const { order, asking } = this.mine();
    if (order !== null) {
      return headlineOf(order, Date.now());
    }

    return asking ? 'Esperando que lo acepten' : 'Ver tu pedido';
  });
}
