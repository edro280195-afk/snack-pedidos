import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { Catalog, formatMoney, Product, ProductPhoto } from 'shared';
import { OrderLink } from '../order/order-api';
import { AddSheet } from './add-sheet';

/** Los que se ven sin tener que abrir el menú completo. */
const FIRST = 4;

/** "¿Se te antojó algo más?" El menú de la tienda, con foto. */
@Component({
  selector: 'app-add-more',
  imports: [AddSheet, ProductPhoto],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './add-more.css',
  template: `
    <h2>¿Se te antojó algo más?</h2>
    @if (showAll() && catalog().categories.length > 1) {
      <div class="filters" role="group" aria-label="Categorías">
        <button
          type="button"
          [class.chosen]="category() === null"
          [attr.aria-pressed]="category() === null"
          (click)="category.set(null)"
        >
          Todo
        </button>
        @for (item of catalog().categories; track item.id) {
          <button
            type="button"
            [class.chosen]="category() === item.id"
            [attr.aria-pressed]="category() === item.id"
            (click)="category.set(item.id)"
          >
            {{ item.name }}
          </button>
        }
      </div>
    }
    <ul>
      @for (product of visible(); track product.id) {
        <li>
          <button type="button" (click)="chosen.set(product)">
            <al-product-photo
              sizes="(max-width: 560px) 45vw, 240px"
              [photosUrl]="photosUrl()"
              [photoId]="product.photoId"
              [color]="product.photoColor"
              [drawing]="drawingOf(product)"
            />
            <span class="name">{{ product.name }}</span>
            <span class="price">{{ money(product.basePrice) }}</span>
          </button>
        </li>
      }
    </ul>
    @if (!showAll() && catalog().products.length > visible().length) {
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

  protected readonly showAll = signal(false);

  /** Si se acabó todo lo de esa categoría, ya no hay dónde estar parado. */
  protected readonly category = linkedSignal<Catalog, string | null>({
    source: this.catalog,
    computation: (catalog, previous) =>
      catalog.categories.find((item) => item.id === previous?.value)?.id ?? null,
  });
  protected readonly chosen = signal<Product | null>(null);
  protected readonly visible = computed(() => {
    const { products } = this.catalog();
    const category = this.category();
    return this.showAll()
      ? products.filter((product) => category === null || product.categoryId === category)
      : products.slice(0, FIRST);
  });
  protected readonly money = formatMoney;

  protected drawingOf(product: Product): string {
    return (
      this.catalog().categories.find((item) => item.id === product.categoryId)?.artKey ?? 'tostitos'
    );
  }

  protected onSent(): void {
    this.chosen.set(null);
    this.sent.emit();
  }
}
