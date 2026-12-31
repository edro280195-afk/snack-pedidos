import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { encode } from 'uqr';

/** Zona blanca que piden los lectores alrededor del código. */
const BORDER = 3;

/** Un código QR. Va sobre blanco: así lo encuentra cualquier cámara. */
@Component({
  selector: 'al-qr',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host,
    svg {
      display: block;
      width: 100%;
    }
  `,
  template: `
    <svg
      role="img"
      shape-rendering="crispEdges"
      [attr.aria-label]="label()"
      [attr.viewBox]="'0 0 ' + code().size + ' ' + code().size"
    >
      <path fill="#000" [attr.d]="code().path" />
    </svg>
  `,
})
export class QrCode {
  readonly text = input.required<string>();
  readonly label = input.required<string>();

  protected readonly code = computed(() => {
    const { data, size } = encode(this.text(), { ecc: 'M', border: BORDER });
    const path = data
      .flatMap((row, y) => row.map((dark, x) => (dark ? `M${String(x)} ${String(y)}h1v1h-1z` : '')))
      .join('');
    return { size, path };
  });
}
