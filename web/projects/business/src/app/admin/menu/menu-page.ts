import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatMoney, Icon, ProductPhoto, Sheet } from 'shared';
import { AdminCategory, AdminProduct } from '../../api/types';
import { Action } from '../../ui/action';
import { Notices } from '../../ui/notices';
import { PageHeader } from '../../ui/page-header';
import { plainText } from '../../ui/plain-text';
import { ProblemNote } from '../../ui/problem-note';
import { CategoryForm } from './category-form';
import { MenuSection, MenuStore } from './menu-store';
import { move } from './move';
import { ProductForm } from './product-form';

type Open =
  | {
      readonly kind: 'product';
      readonly product: AdminProduct | null;
      readonly categoryId?: string;
    }
  | { readonly kind: 'category'; readonly category: AdminCategory | null };

/** Con menos se encuentran a simple vista. */
const SEARCH_FROM = 10;

@Component({
  selector: 'app-menu-page',
  imports: [
    CategoryForm,
    Icon,
    PageHeader,
    ProblemNote,
    ProductForm,
    ProductPhoto,
    RouterLink,
    Sheet,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './menu.css'],
  templateUrl: './menu-page.html',
})
export class MenuPage {
  private readonly notices = inject(Notices);
  protected readonly menu = inject(MenuStore);
  protected readonly money = formatMoney;
  protected readonly action = new Action();
  protected readonly open = signal<Open | null>(null);

  /** Mientras se ordena, el orden que se está armando. Nulo el resto del tiempo. */
  protected readonly sorting = signal<readonly MenuSection[] | null>(null);
  protected readonly search = signal('');
  protected readonly canSearch = computed(
    () => this.menu.sections().flatMap(({ products }) => products).length >= SEARCH_FROM,
  );
  protected readonly sections = computed(() => {
    const wanted = plainText(this.search());
    return this.sorting() ?? (wanted ? this.found(wanted) : this.menu.sections());
  });
  protected readonly removedCategories = computed(() =>
    this.menu.catalog().categories.filter((category) => !category.active),
  );
  protected readonly removedProducts = computed(() =>
    this.menu.catalog().products.filter((product) => !product.active),
  );
  protected readonly isNew = computed(
    () => this.menu.loaded() && this.menu.catalog().categories.length === 0,
  );

  protected addProduct(categoryId?: string): void {
    this.open.set({ kind: 'product', product: null, categoryId });
  }

  /** Se ordena el menú completo: con una búsqueda a medias se perderían los que no se ven. */
  protected startSorting(): void {
    this.search.set('');
    this.sorting.set(this.menu.sections());
  }

  protected useTemplate(): Promise<boolean> {
    return this.action.run(() => this.menu.useTemplate());
  }

  protected moveCategory(from: number, to: number): void {
    this.sorting.update((sections) => sections && move(sections, from, to));
  }

  protected moveProduct(section: number, from: number, to: number): void {
    this.sorting.update(
      (sections) =>
        sections?.map((entry, index) =>
          index === section ? { ...entry, products: move(entry.products, from, to) } : entry,
        ) ?? null,
    );
  }

  /** Lo que se llama así. Si es el nombre de una categoría, salen todos los suyos. */
  private found(wanted: string): readonly MenuSection[] {
    return this.menu
      .sections()
      .map((section) =>
        plainText(section.category.name).includes(wanted)
          ? section
          : {
              ...section,
              products: section.products.filter(({ name }) => plainText(name).includes(wanted)),
            },
      )
      .filter(({ products }) => products.length > 0);
  }

  protected async saveOrder(): Promise<void> {
    const sections = this.sorting();
    if (sections && (await this.action.run(() => this.menu.saveOrder(sections)))) {
      this.sorting.set(null);
      this.notices.show('Orden guardado');
    }
  }
}
