import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { OrderQr } from './order-qr';

/** El QR dentro del visor de una cámara, con una luz que lo recorre por debajo: nunca tapa los cuadros. */
@Component({
  selector: 'app-scan-frame',
  imports: [OrderQr],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './scan-frame.css',
  template: `
    <div class="window" aria-hidden="true"><div class="beam"></div></div>
    <app-order-qr [token]="token()" />
    <svg class="corners" viewBox="0 0 100 100" aria-hidden="true">
      <path
        d="M2 17V9a7 7 0 0 1 7-7h8M83 2h8a7 7 0 0 1 7 7v8M98 83v8a7 7 0 0 1-7 7h-8M17 98H9a7 7 0 0 1-7-7v-8"
      />
    </svg>
  `,
})
export class ScanFrame {
  readonly token = input.required<string>();
}
