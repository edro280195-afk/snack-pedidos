import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { formatMoney, Icon, Sheet } from 'shared';
import { ShopStore } from '../../shop/shop-store';
import { CustomerPass } from '../customer-pass';

const CLOSES_AFTER_MS = 20_000;

/** Menos de esto nadie alcanza a leer el cambio: es el segundo toque de "Enviar a cocina", que cae en esta hoja. */
const UNREAD_MS = 800;

/**
 * El pedido ya está en cocina. Primero el cambio, que es para el cajero; luego el QR, que es para el cliente. Nunca los
 * dos a la vez: la pantalla se voltea hacia el cliente.
 */
@Component({
  selector: 'app-order-sent',
  imports: [CustomerPass, Icon, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .change {
      margin-top: 6px;
      padding: 22px 20px 26px;
      border-radius: var(--radius-l);
      background: var(--limon);
      font: 400 30px/1.2 var(--font-display);
      text-align: center;
    }

    strong {
      display: block;
      font-size: clamp(76px, 17vw, 124px);
      font-weight: 400;
      line-height: 0.98;
      animation: arrive 260ms cubic-bezier(0.2, 0.9, 0.3, 1);
    }

    @keyframes arrive {
      from {
        opacity: 0;
        transform: scale(0.7);
      }
    }
  `,
  template: `
    @if (owesChange()) {
      <al-sheet
        [heading]="'Pedido ' + number() + (shop.online() ? ' enviado' : ' guardado')"
        (closed)="skip()"
      >
        <p class="change">
          Dale <strong>{{ money(change()) }}</strong> de cambio
        </p>
        <div class="sheet-foot">
          <button type="button" class="button" (click)="skip()">Siguiente pedido</button>
          <button type="button" class="button button-primary" (click)="showPass()">
            <al-icon name="qr" [size]="26" /> Mostrar QR
          </button>
        </div>
      </al-sheet>
    } @else {
      <app-customer-pass
        [number]="number()"
        [name]="name()"
        [token]="token()"
        (closed)="closed.emit()"
      />
    }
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
  protected readonly owesChange = linkedSignal(() => this.change() > 0);
  private readonly shownAt = performance.now();
  private timer = this.closeLater();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.timer);
    });
  }

  protected showPass(): void {
    if (this.wasRead()) {
      this.owesChange.set(false);
      clearTimeout(this.timer);
      this.timer = this.closeLater();
    }
  }

  /** El cliente no quiso el QR. */
  protected skip(): void {
    if (this.wasRead()) {
      this.closed.emit();
    }
  }

  private wasRead(): boolean {
    return performance.now() - this.shownAt >= UNREAD_MS;
  }

  /** Si nadie toca nada, el mostrador queda libre para el siguiente pedido. */
  private closeLater(): ReturnType<typeof setTimeout> {
    return setTimeout(() => {
      this.closed.emit();
    }, CLOSES_AFTER_MS);
  }
}
