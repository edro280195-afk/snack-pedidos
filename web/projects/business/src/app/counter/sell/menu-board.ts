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
import { formatMoney, Product } from 'shared';
import { readProblem } from '../../api/problem';
import { Session } from '../../session/session';
import { ItemPhoto } from '../../shop/item-photo';
import { ShopStore } from '../../shop/shop-store';
import { Notices } from '../../ui/notices';

/** Lo que se asoma de la categoría anterior al saltar a otra. */
const PEEK = 2;

/** Alcanza para buscar el siguiente producto que se acabó. */
const MARKING_IDLE_MS = 10_000;

/**
 * Todo el menú en una sola lista, por categorías. La columna de la izquierda no filtra: lleva a cada una, y al deslizar
 * marca en cuál vas. Crece hacia abajo, sin esconder nada. Aquí también se marca lo que se acabó.
 */
@Component({
  selector: 'app-menu-board',
  imports: [ItemPhoto, RouterLink],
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
  private readonly column = viewChild.required<ElementRef<HTMLElement>>('column');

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

  /** En qué categoría vas. */
  protected readonly current = linkedSignal(() => this.sections().at(0)?.category.id ?? null);

  /** La que se acaba de tocar brinca un poco: si ya estaba a la vista, así se encuentra. */
  protected readonly lit = signal<string | null>(null);

  /** Lo que se tocó manda hasta que alguien deslice: la última categoría no siempre alcanza a subir. */
  protected held = false;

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

  protected touch(): void {
    this.held = false;
    this.stillMarking();
  }

  /** Se apaga solo: si alguien olvida "Listo", lo siguiente que se toque se vende en vez de quedar agotado. */
  private stillMarking(): void {
    clearTimeout(this.idle);
    if (this.marking()) {
      this.idle = setTimeout(() => {
        this.marking.set(false);
      }, MARKING_IDLE_MS);
    }
  }

  protected jump(categoryId: string): void {
    const board = this.board().nativeElement;
    const family = this.families().find((one) => one.dataset['category'] === categoryId);
    this.stillMarking();
    this.held = true;
    this.current.set(categoryId);
    this.lit.set(categoryId);
    board.scrollTop = (family?.offsetTop ?? 0) - PEEK;
  }

  protected follow(): void {
    this.stillMarking();
    if (!this.held) {
      const board = this.board().nativeElement;
      const top = board.scrollTop + 24;
      // Al tocar fondo ya se ve la última, aunque no haya llegado arriba.
      const atEnd = board.scrollTop + board.clientHeight >= board.scrollHeight - 2;
      const passed = this.families().filter((one) => atEnd || one.offsetTop <= top);
      // Las que comparten renglón empiezan a la misma altura: cuenta la primera.
      const last = passed.at(-1)?.offsetTop;
      this.current.set(
        passed.find((one) => one.offsetTop === last)?.dataset['category'] ?? this.current(),
      );
      this.reveal();
    }
  }

  /** La columna sigue a la categoría en la que vas, sin mover el resto de la pantalla. */
  private reveal(): void {
    const column = this.column().nativeElement;
    const index = this.sections().findIndex((one) => one.category.id === this.current());
    const button = column.children.item(index);
    if (button instanceof HTMLElement) {
      const top = button.offsetTop - column.offsetTop;
      const lowest = top - PEEK;
      const highest = top + button.offsetHeight + 14 - column.clientHeight;
      column.scrollTop = Math.min(lowest, Math.max(highest, column.scrollTop));
    }
  }

  private families(): readonly HTMLElement[] {
    return Array.from(this.board().nativeElement.querySelectorAll<HTMLElement>('.family'));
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
