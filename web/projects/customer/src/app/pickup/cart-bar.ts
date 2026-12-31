import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { formatMoney } from 'shared';
import { Cart } from './cart';

/** Lo que lleva, siempre a la vista mientras sigue escogiendo. */
@Component({
  selector: 'app-cart-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      position: sticky;
      bottom: 0;
      z-index: 3;
      display: block;
      padding: 12px 16px calc(18px + env(safe-area-inset-bottom));
      pointer-events: none;
      animation: arrive 320ms cubic-bezier(0.16, 1, 0.3, 1);
    }

    @keyframes arrive {
      from {
        transform: translateY(100%);
      }
    }

    button {
      display: flex;
      gap: 14px;
      align-items: center;
      width: 100%;
      max-width: 560px;
      min-height: 66px;
      margin: 0 auto;
      padding: 0 20px 0 14px;
      border-radius: 24px;
      pointer-events: auto;
    }

    .count {
      display: grid;
      place-items: center;
      min-width: 40px;
      height: 40px;
      border-radius: 14px;
      background: var(--blanco);
      color: var(--tinta);
      font: 400 22px/1 var(--font-display);
    }

    .name {
      flex: 1;
      text-align: left;
    }

    strong {
      font: 400 26px/1 var(--font-display);
    }
  `,
  template: `
    <button type="button" class="button button-primary" (click)="opened.emit()">
      <span class="count">{{ cart.count() }}</span>&ngsp;<span class="name">Ver tu pedido</span
      >&ngsp;
      <strong>{{ money(cart.total()) }}</strong>
    </button>
  `,
})
export class CartBar {
  readonly opened = output();
  protected readonly cart = inject(Cart);
  protected readonly money = formatMoney;
}
