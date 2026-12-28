import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ProductPhoto } from 'shared';
import { PhotoShelf } from './photo-shelf';
import { ShopStore } from './shop-store';

/** La foto de un producto del menú o de un pedido. Sin foto, el dibujo que se le parece. */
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
      [photosUrl]="photosUrl()"
      [photoId]="item().photoId"
      [name]="item().name ?? item().productName ?? ''"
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
    readonly name?: string;
    readonly productName?: string;
  }>();

  /** Ancho en pantalla, para bajar la medida justa. */
  readonly sizes = input('58px');

  private readonly shop = inject(ShopStore);
  private readonly shelf = inject(PhotoShelf, { optional: true });
  protected readonly photosUrl = computed(
    () =>
      this.shelf?.folderOf(this.item().photoId ?? '') ??
      this.shop.state()?.business.photosUrl ??
      '',
  );
  protected readonly drawing = computed(
    () =>
      this.shop
        .state()
        ?.catalog.categories.find((category) => category.id === this.item().categoryId)?.artKey ??
      'tostitos',
  );
}
