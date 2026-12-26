import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatMoney, Icon, Product } from 'shared';
import { readProblem } from '../../api/problem';
import { ItemPhoto } from '../../shop/item-photo';
import { ShopStore } from '../../shop/shop-store';
import { Notices } from '../../ui/notices';

/** El menú con fotos y sus categorías. Aquí también se marca lo que se acabó. */
@Component({
  selector: 'app-menu-board',
  imports: [Icon, ItemPhoto, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './menu-board.css',
  templateUrl: './menu-board.html',
})
export class MenuBoard {
  readonly picked = output<Product>();

  private readonly notices = inject(Notices);
  protected readonly shop = inject(ShopStore);
  protected readonly money = formatMoney;

  private readonly products = computed(() => this.shop.state()?.catalog.products ?? []);

  /** Una categoría sin productos solo estorba. */
  protected readonly categories = computed(() =>
    (this.shop.state()?.catalog.categories ?? []).filter((category) =>
      this.products().some((product) => product.categoryId === category.id),
    ),
  );
  protected readonly categoryId = signal<string | null>(null);
  protected readonly shown = computed(() => {
    const id = this.categoryId();
    const chosen = this.categories().find((category) => category.id === id);
    return this.categories()
      .filter((category) => chosen === undefined || category === chosen)
      .flatMap((category) =>
        this.products().filter((product) => product.categoryId === category.id),
      );
  });

  /** Marcar qué se acabó, o qué ya volvió a haber. */
  protected readonly marking = signal(false);

  protected async tap(product: Product): Promise<void> {
    if (this.marking()) {
      await this.toggleAvailable(product);
    } else if (product.available) {
      this.picked.emit(product);
    }
  }

  private async toggleAvailable(product: Product): Promise<void> {
    const available = !product.available;
    try {
      await this.shop.send({
        type: 'product.setAvailable',
        payload: { productId: product.id, available },
      });
      this.notices.show(available ? `Ya hay ${product.name}` : `${product.name}: agotado`);
    } catch (error: unknown) {
      this.notices.warn(readProblem(error).message);
    }
  }
}
