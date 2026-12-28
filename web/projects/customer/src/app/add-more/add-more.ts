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
import { OrderLink } from '../order/order-api';
import { AddSheet } from './add-sheet';

/** Los que se ven sin tener que abrir el menú completo. */
const FIRST = 4;

/** Una parte del menú. */
interface Section {
  readonly id: string;
  readonly name: string;
  readonly products: readonly Product[];
}

/** "¿Se te antojó algo más?" El menú de la tienda, con foto. */
@Component({
  selector: 'app-add-more',
  imports: [AddSheet, Icon, ProductPhoto],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './add-more.css',
  template: `
    <h2>¿Se te antojó algo más?</h2>
    @if (showAll() && sections().length > 1) {
      <nav aria-label="Categorías">
        @for (section of sections(); track section.id; let index = $index) {
          <button type="button" class="key" (click)="goTo(index)">{{ section.name }}</button>
        }
      </nav>
    }
    @for (section of visible(); track section.id) {
      <section>
        @if (showAll()) {
          <h3 #title tabindex="-1">{{ section.name }}</h3>
        }
        <ul>
          @for (product of section.products; track product.id) {
            <li>
              <button type="button" class="key" (click)="chosen.set(product)">
                <al-product-photo
                  sizes="(max-width: 560px) 45vw, 240px"
                  [photosUrl]="photosUrl()"
                  [photoId]="product.photoId"
                  [color]="product.photoColor"
                  [drawing]="drawingOf(product)"
                  [name]="product.name"
                />
                <span class="name">{{ product.name }}</span>
                <span class="price">
                  {{ money(product.basePrice) }}
                  <al-icon name="plus" [size]="22" />
                </span>
              </button>
            </li>
          }
        </ul>
      </section>
    }
    @if (!showAll() && catalog().products.length > FIRST) {
      <button type="button" class="button" (click)="showAll.set(true)">Ver todo el menú</button>
    }
    @if (chosen(); as product) {
      <app-add-sheet
        [link]="link()"
        [product]="product"
        [catalog]="catalog()"
        [photosUrl]="photosUrl()"
        [drawing]="drawingOf(product)"
        (closed)="chosen.set(null)"
        (sent)="onSent()"
      />
    }
  `,
})
export class AddMore {
  readonly link = input.required<OrderLink>();
  readonly catalog = input.required<Catalog>();
  readonly photosUrl = input.required<string>();
  readonly sent = output();

  private readonly titles = viewChildren<ElementRef<HTMLElement>>('title');
  protected readonly showAll = signal(false);

  protected readonly chosen = signal<Product | null>(null);

  /** Solo las categorías que tienen algo que pedir. */
  protected readonly sections = computed<readonly Section[]>(() => {
    const { categories, products } = this.catalog();
    return categories
      .map(({ id, name }) => ({
        id,
        name,
        products: products.filter((product) => product.categoryId === id),
      }))
      .filter((section) => section.products.length > 0);
  });
  protected readonly visible = computed<readonly Section[]>(() =>
    this.showAll()
      ? this.sections()
      : [{ id: 'primeros', name: '', products: this.catalog().products.slice(0, FIRST) }],
  );
  protected readonly FIRST = FIRST;
  protected readonly money = formatMoney;

  protected drawingOf(product: Product): string {
    return (
      this.catalog().categories.find((item) => item.id === product.categoryId)?.artKey ?? 'tostitos'
    );
  }

  /** Lleva a su parte del menú sin esconder lo demás. */
  protected goTo(index: number): void {
    const title = this.titles().at(index)?.nativeElement;
    title?.scrollIntoView({ block: 'start' });
    title?.focus({ preventScroll: true });
  }

  protected onSent(): void {
    this.chosen.set(null);
    this.sent.emit();
  }
}
