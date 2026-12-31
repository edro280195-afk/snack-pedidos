import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { QrCode } from 'shared';
import { CUSTOMER_PAGE_URL, orderLink } from '../customer-url';
import { ShopStore } from '../shop/shop-store';

/** El QR con el que el cliente sigue su pedido. */
@Component({
  selector: 'app-order-qr',
  imports: [QrCode],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<al-qr label="Código QR del pedido" [text]="link()" />`,
})
export class OrderQr {
  readonly token = input.required<string>();

  private readonly pageUrl = inject(CUSTOMER_PAGE_URL);
  private readonly shop = inject(ShopStore);

  protected readonly link = computed(() =>
    orderLink(this.pageUrl, this.shop.state()?.business.slug ?? '', this.token()),
  );
}
