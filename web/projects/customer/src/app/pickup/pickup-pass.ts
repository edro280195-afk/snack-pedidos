import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { QrCode } from 'shared';
import { OrderLink } from '../order/order-api';

/**
 * Lo que enseña al llegar quien ordenó desde la app: la tienda lo escanea y abre justo su pedido. Lleva el mismo enlace de
 * esta página, sin nombre ni teléfono, y se dibuja aquí mismo: sirve aunque se vaya la señal.
 */
@Component({
  selector: 'app-pickup-pass',
  imports: [QrCode],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      justify-self: center;
      width: min(100%, 340px);
      border-radius: 30px;
      background: var(--blanco);
      box-shadow:
        0 5px 0 rgb(22 33 61 / 16%),
        0 18px 30px rgb(16 38 59 / 16%);
      text-align: center;
    }

    :host-context(.ready) {
      --around: var(--limon);
    }

    .code {
      width: min(100%, 288px);
      margin: 0 auto;
      padding: 20px 20px 12px;
    }

    /* El talón, con la línea y las muescas por donde se corta un boleto. Las muescas dejan ver el color de la página. */
    .stub {
      position: relative;
      padding: 16px 22px 22px;
      border-top: 3px dashed var(--linea);
    }

    .stub::before,
    .stub::after {
      position: absolute;
      top: -15px;
      width: 13px;
      height: 26px;
      background: var(--around, var(--agua));
      content: '';
    }

    .stub::before {
      left: 0;
      border-radius: 0 13px 13px 0;
    }

    .stub::after {
      right: 0;
      border-radius: 13px 0 0 13px;
    }

    .order {
      font-size: 19px;
      font-weight: 700;
      line-height: 1;
    }

    .number {
      display: block;
      margin-top: 4px;
      font: 400 clamp(64px, 20vw, 88px) / 0.95 var(--font-display);
    }

    .how {
      margin-top: 8px;
      font-size: 18px;
      font-weight: 600;
      line-height: 1.3;
      text-wrap: balance;
    }
  `,
  template: `
    <div class="code"><al-qr label="Código QR de tu pedido" [text]="url()" /></div>
    <div class="stub">
      <p class="order">
        Pedido <strong class="number">{{ number() }}</strong>
      </p>
      <p class="how">Enséñalo al recoger</p>
    </div>
  `,
})
export class PickupPass {
  readonly link = input.required<OrderLink>();
  readonly number = input.required<string>();

  protected readonly url = computed(
    () => `${location.origin}/${this.link().business}/p/${this.link().token}`,
  );
}
