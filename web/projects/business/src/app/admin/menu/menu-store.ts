import { HttpClient, httpResource } from '@angular/common/http';
import { computed, inject, Injectable } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';
import {
  AdminCatalog,
  AdminCategory,
  AdminOptionGroup,
  AdminProduct,
  SaveCategory,
  SaveOptionGroup,
  SaveProduct,
} from '../../api/types';

const URL = '/api/admin/catalog';

const EMPTY: AdminCatalog = { photosUrl: '', categories: [], products: [], optionGroups: [] };

export interface MenuSection {
  readonly category: AdminCategory;
  readonly products: readonly AdminProduct[];
}

/** El menú que se edita en Administración. Después de cada cambio lo vuelve a leer del servidor. */
@Injectable()
export class MenuStore {
  private readonly http = inject(HttpClient);
  private readonly resource = httpResource<AdminCatalog>(() => URL);

  readonly failed = computed(() => this.resource.error() !== undefined);
  readonly loaded = computed(() => this.resource.hasValue());
  readonly catalog = computed(() => (this.resource.hasValue() ? this.resource.value() : EMPTY));

  /** Lo que se vende, como se ve en el Mostrador. */
  readonly sections = computed<readonly MenuSection[]>(() => {
    const { categories, products } = this.catalog();
    return categories
      .filter((category) => category.active)
      .map((category) => ({
        category,
        products: products.filter(
          (product) => product.active && product.categoryId === category.id,
        ),
      }));
  });

  readonly withoutPhoto = computed(() =>
    this.sections()
      .flatMap((section) => section.products)
      .filter((product) => product.photoId === null),
  );

  drawingOf(product: AdminProduct): string {
    return (
      this.catalog().categories.find((category) => category.id === product.categoryId)?.artKey ??
      'papas'
    );
  }

  reload(): void {
    this.resource.reload();
  }

  useTemplate(): Promise<void> {
    return this.change(this.http.post(`${URL}/template`, null));
  }

  saveCategory(category: AdminCategory | null, changes: SaveCategory): Promise<string> {
    return this.save('categories', category?.id, changes);
  }

  saveProduct(product: AdminProduct | null, changes: SaveProduct): Promise<string> {
    return this.save('products', product?.id, changes);
  }

  saveOptionGroup(group: AdminOptionGroup | null, changes: SaveOptionGroup): Promise<string> {
    return this.save('option-groups', group?.id, changes);
  }

  savePhoto(product: AdminProduct, photoId: string): Promise<void> {
    return this.change(this.http.put(`${URL}/products/${product.id}/photo`, { photoId }));
  }

  /** Agotado o disponible, sin tocar lo demás del producto. */
  setAvailable(productId: string, available: boolean): Promise<void> {
    return this.change(this.http.put(`${URL}/products/${productId}/available`, { available }));
  }

  async saveOrder(sections: readonly MenuSection[]): Promise<void> {
    const products = sections.flatMap((section) => section.products);
    await firstValueFrom(
      this.http.put(`${URL}/categories/order`, {
        ids: sections.map((section) => section.category.id),
      }),
    );
    if (products.length > 0) {
      await firstValueFrom(
        this.http.put(`${URL}/products/order`, { ids: products.map((product) => product.id) }),
      );
    }

    this.reload();
  }

  /** Regresa el id, para poder usar enseguida lo que se acaba de crear. */
  private async save(kind: string, id: string | undefined, body: object): Promise<string> {
    if (id !== undefined) {
      await this.change(this.http.put(`${URL}/${kind}/${id}`, body));
      return id;
    }

    const created = await firstValueFrom(this.http.post<{ id: string }>(`${URL}/${kind}`, body));
    this.reload();
    return created.id;
  }

  private async change(call: Observable<unknown>): Promise<void> {
    await firstValueFrom(call);
    this.reload();
  }
}
