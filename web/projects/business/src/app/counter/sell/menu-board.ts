import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatMoney, Icon, Product } from 'shared';
import { readProblem } from '../../api/problem';
import { Session } from '../../session/session';
import { ItemPhoto } from '../../shop/item-photo';
import { ShopStore } from '../../shop/shop-store';
import { Notices } from '../../ui/notices';

/** Alcanza para buscar el siguiente producto que se acabó. */
const MARKING_IDLE_MS = 10_000;

/**
 * El menú por categorías. La columna de la izquierda filtra: "Todo" las enseña juntas y cada una, solo lo suyo. Crece
 * hacia abajo, y "Todo" no se va al deslizarla. Aquí también se marca lo que se acabó.
 */
@Component({
  selector: 'app-menu-board',
  imports: [Icon, ItemPhoto, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './menu-board.css',
  templateUrl: './menu-board.html',
})
export class MenuBoard {
  /** Cuántos lleva el pedido de cada producto. */
  readonly counts = input<ReadonlyMap<string, number>>(new Map());
  readonly picked = output<Product>();

  private readonly notices = inject(Notices);
  private readonly session = inject(Session);
  protected readonly shop = inject(ShopStore);
  protected readonly money = formatMoney;

  private readonly board = viewChild.required<ElementRef<HTMLElement>>('products');

  /** Una categoría sin productos solo estorba. */
  protected readonly sections = computed(() => {
    const catalog = this.shop.state()?.catalog;
    return (catalog?.categories ?? [])
      .map((category) => ({
        category,
        products: catalog?.products.filter((product) => product.categoryId === category.id) ?? [],
      }))
      .filter((section) => section.products.length > 0);
  });

  /** La categoría que se eligió ver. Nulo es "Todo", y también si el dueño quitó la que se veía. */
  private readonly chosen = signal<string | null>(null);
  protected readonly only = computed(
    () => this.sections().find(({ category }) => category.id === this.chosen()) ?? null,
  );
  protected readonly shown = computed(() => {
    const only = this.only();
    return only ? [only] : this.sections();
  });

  /** Marcar qué se acabó, o qué ya volvió a haber. Si llega otra persona, empieza vendiendo. */
  protected readonly marking = linkedSignal({
    source: () => this.session.person()?.id,
    computation: () => false,
  });
  private idle: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.idle);
    });
  }

  protected mark(on: boolean): void {
    this.marking.set(on);
    this.stillMarking();
  }

  /** Siempre desde arriba: lo que se deslizó en una categoría no dice nada de la otra. */
  protected show(categoryId: string | null): void {
    this.stillMarking();
    this.chosen.set(categoryId);
    this.board().nativeElement.scrollTop = 0;
  }

  /** Se apaga solo: si alguien olvida "Listo", lo siguiente que se toque se vende en vez de quedar agotado. */
  protected stillMarking(): void {
    clearTimeout(this.idle);
    if (this.marking()) {
      this.idle = setTimeout(() => {
        this.marking.set(false);
      }, MARKING_IDLE_MS);
    }
  }

  protected async tap(product: Product): Promise<void> {
    if (this.marking()) {
      this.stillMarking();
      await this.toggleAvailable(product.id);
    } else if (product.available) {
      this.picked.emit(product);
    }
  }

  private async toggleAvailable(productId: string): Promise<void> {
    // Como está ahora, no como estaba al pintarse el botón.
    const product = this.shop.state()?.catalog.products.find((one) => one.id === productId);
    if (product && (await this.setAvailable(product, !product.available))) {
      this.notices.showUndoable(
        product.available ? `${product.name}: agotado` : `Ya hay ${product.name}`,
        () => void this.setAvailable(product, product.available),
      );
    }
  }

  private async setAvailable(product: Product, available: boolean): Promise<boolean> {
    try {
      await this.shop.send({
        type: 'product.setAvailable',
        payload: { productId: product.id, available },
      });
      return true;
    } catch (error: unknown) {
      this.notices.warn(readProblem(error).message);
      return false;
    }
  }
}
