import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { encode } from 'uqr';
import { CUSTOMER_PAGE_URL, orderLink } from '../customer-url';
import { ShopStore } from '../shop/shop-store';

/** Zona blanca que piden los lectores alrededor del código. */
const BORDER = 3;

/** El QR con el que el cliente sigue su pedido. */
@Component({
  selector: 'app-order-qr',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    svg {
      display: block;
      width: 100%;
      border-radius: var(--radius-l);
      background: var(--blanco);
    }
  `,
  template: `
    <svg
      role="img"
      aria-label="Código QR del pedido"
      shape-rendering="crispEdges"
      [attr.viewBox]="'0 0 ' + code().size + ' ' + code().size"
    >
      <path fill="#000" [attr.d]="code().path" />
    </svg>
  `,
})
export class OrderQr {
  readonly token = input.required<string>();

  private readonly pageUrl = inject(CUSTOMER_PAGE_URL);
  private readonly shop = inject(ShopStore);

  protected readonly code = computed(() => {
    const slug = this.shop.state()?.business.slug ?? '';
    const { data, size } = encode(orderLink(this.pageUrl, slug, this.token()), {
      ecc: 'M',
      border: BORDER,
    });
    const path = data
      .flatMap((row, y) => row.map((dark, x) => (dark ? `M${String(x)} ${String(y)}h1v1h-1z` : '')))
      .join('');
    return { size, path };
  });
}
