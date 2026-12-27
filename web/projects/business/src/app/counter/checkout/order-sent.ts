import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
} from '@angular/core';
import { formatMoney } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { Sheet } from '../../ui/sheet';
import { OrderQr } from '../order-qr';

const CLOSES_AFTER_MS = 20_000;

/** El pedido ya está en cocina: su número, el cambio y el QR para el cliente. */
@Component({
  selector: 'app-order-sent',
  imports: [OrderQr, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .body {
      display: grid;
      grid-template-columns: 1fr minmax(220px, 340px);
      gap: 28px;
      align-items: center;
    }

    .number {
      font: 400 clamp(96px, 16vw, 170px) / 0.9 var(--font-display);
    }

    .name {
      margin-top: 8px;
      font-size: 26px;
      font-weight: 700;
      overflow-wrap: anywhere;
    }

    .change {
      margin-top: 20px;
      padding: 14px 20px;
      border-radius: var(--radius-l);
      background: var(--limon);
      font: 400 34px/1.15 var(--font-display);
    }

    .qr p {
      margin-top: 10px;
      font-weight: 700;
      text-align: center;
    }

    .button-primary {
      width: 100%;
      min-height: 72px;
      margin-top: 24px;
      font-size: 24px;
    }

    @media (max-width: 699px) {
      .body {
        grid-template-columns: 1fr;
        text-align: center;
      }

      .qr {
        max-width: 240px;
        margin: auto;
      }
    }
  `,
  template: `
    <app-sheet
      [wide]="true"
      [heading]="shop.online() ? 'Pedido enviado' : 'Pedido guardado'"
      (closed)="closed.emit()"
    >
      <div class="body">
        <div>
          <p class="number">{{ number() }}</p>
          <p class="name">{{ name() || 'Sin nombre' }}</p>
          @if (change() > 0) {
            <p class="change">Dale {{ money(change()) }} de cambio</p>
          }
        </div>
        <div class="qr">
          <app-order-qr [token]="token()" />
          <p>
            {{
              shop.online()
                ? 'Que lo escanee para ver su pedido'
                : 'Que lo escanee. Abre al volver el internet'
            }}
          </p>
        </div>
      </div>
      <button type="button" class="button button-primary" (click)="closed.emit()">
        Siguiente pedido
      </button>
    </app-sheet>
  `,
})
export class OrderSent {
  readonly number = input.required<string>();
  readonly name = input.required<string>();
  readonly change = input.required<number>();
  readonly token = input.required<string>();
  readonly closed = output();

  protected readonly shop = inject(ShopStore);
  protected readonly money = formatMoney;

  constructor() {
    const timer = setTimeout(() => {
      this.closed.emit();
    }, CLOSES_AFTER_MS);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(timer);
    });
  }
}
