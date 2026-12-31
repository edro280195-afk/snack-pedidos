import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChildren,
} from '@angular/core';
import { Catalog, formatMoney, Icon, Product, ProductPhoto } from 'shared';
import { ArtTiles } from './art-tiles';
import { PriceTag } from './price-tag';

/** Una parte del menú. */
interface Section {
  readonly id: string;
  readonly name: string;
  readonly drawing: string;
  readonly products: readonly Product[];
}

/** El dibujo de su categoría, para cuando el producto no tiene foto. */
export function drawingOf(product: Product, { categories }: Catalog): string {
  return categories.find(({ id }) => id === product.categoryId)?.artKey ?? 'tostitos';
}

/** El menú de la tienda por categorías, con foto y precio. */
@Component({
  selector: 'app-menu-list',
  imports: [ArtTiles, Icon, PriceTag, ProductPhoto],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './menu-list.css',
  template: `
    @if (complete() && sections().length > 1) {
      <nav aria-label="Categorías">
        <app-art-tiles [tiles]="sections()" (picked)="goTo($event)" />
      </nav>
    }
    @for (section of visible(); track section.id) {
      <section>
        @if (complete()) {
          <h3 #title tabindex="-1" [attr.data-id]="section.id">{{ section.name }}</h3>
        }
        <ul>
          @for (product of section.products; track product.id) {
            <li>
              <button type="button" class="key" (click)="picked.emit(product)">
                <span class="name">
                  {{ product.name }}
                  @if (adds()) {
                    <al-icon name="plus" [size]="22" />
                  }
                </span>
                <span class="photo">
                  <al-product-photo
                    sizes="(max-width: 560px) 45vw, 240px"
                    [photosUrl]="photosUrl()"
                    [photoId]="product.photoId"
                    [color]="product.photoColor"
                    [drawing]="drawingOf(product, catalog())"
                    [name]="product.name"
                  />
                  <app-price-tag>{{ money(product.basePrice) }}</app-price-tag>
                </span>
              </button>
            </li>
          }
        </ul>
      </section>
    }
    @if (!complete()) {
      <button type="button" class="button" (click)="showAll.set(true)">Ver todo el menú</button>
    }
  `,
})
export class MenuList {
  readonly catalog = input.required<Catalog>();
  readonly photosUrl = input.required<string>();

  /** Cuántos enseñar antes de "Ver todo el menú". Sin esto sale completo. */
  readonly first = input(Infinity);

  /** Si al tocarlo se puede pedir, o solo se ve. */
  readonly adds = input(false);
  readonly picked = output<Product>();

  private readonly titles = viewChildren<ElementRef<HTMLElement>>('title');
  protected readonly showAll = signal(false);
  protected readonly complete = computed(() => this.showAll() || this.first() === Infinity);

  /** Solo las categorías que tienen algo que pedir. */
  protected readonly sections = computed<readonly Section[]>(() => {
    const { categories, products } = this.catalog();
    return categories
      .map(({ id, name, artKey }) => ({
        id,
        name,
        drawing: artKey,
        products: products.filter((product) => product.categoryId === id),
      }))
      .filter((section) => section.products.length > 0);
  });
  protected readonly visible = computed<readonly Section[]>(() =>
    this.complete()
      ? this.sections()
      : [
          {
            id: 'primeros',
            name: '',
            drawing: '',
            products: this.catalog().products.slice(0, this.first()),
          },
        ],
  );
  protected readonly money = formatMoney;
  protected readonly drawingOf = drawingOf;

  /** Lleva a su parte del menú sin esconder lo demás. */
  protected goTo(id: string): void {
    const title = this.titles().find(({ nativeElement }) => nativeElement.dataset['id'] === id);
    title?.nativeElement.scrollIntoView({ block: 'start' });
    title?.nativeElement.focus({ preventScroll: true });
  }
}
