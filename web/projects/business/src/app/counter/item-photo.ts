import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ProductPhoto } from 'shared';
import { ShopStore } from '../shop/shop-store';

/** La foto de un producto del menú o de un pedido. Sin foto, el dibujo de su categoría. */
@Component({
  selector: 'app-item-photo',
  imports: [ProductPhoto],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      flex: none;
      overflow: hidden;
      width: var(--photo-size, 58px);
      border-radius: var(--radius-m);
    }
  `,
  template: `
    <al-product-photo
      [photosUrl]="shop.state()?.business?.photosUrl ?? ''"
      [photoId]="item().photoId"
      [color]="item().photoColor ?? null"
      [drawing]="drawing()"
      [sizes]="sizes()"
    />
  `,
})
export class ItemPhoto {
  readonly item = input.required<{
    readonly categoryId: string;
    readonly photoId: string | null;
    readonly photoColor?: string | null;
  }>();

  /** Ancho en pantalla, para bajar la medida justa. */
  readonly sizes = input('58px');

  protected readonly shop = inject(ShopStore);
  protected readonly drawing = computed(
    () =>
      this.shop
        .state()
        ?.catalog.categories.find((category) => category.id === this.item().categoryId)?.artKey ??
      'tostitos',
  );
}
