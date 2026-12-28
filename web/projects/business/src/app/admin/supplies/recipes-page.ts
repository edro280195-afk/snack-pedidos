import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { optionLabel, ProductPhoto, Sheet } from 'shared';
import { AdminOptionGroup, AdminProduct, RecipeAmount } from '../../api/types';
import { formatQuantity } from '../../supplies/quantity';
import { MenuStore } from '../menu/menu-store';
import { RecipeForm, RecipeOwner } from './recipe-form';
import { SuppliesStore } from './supplies-store';

/** Cuánto lleva cada producto. Sin cantidades se vende igual, pero no se puede avisar. */
@Component({
  selector: 'app-recipes-page',
  imports: [ProductPhoto, RecipeForm, RouterLink, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../admin-page.css', './supplies.css'],
  styles: `
    al-product-photo {
      flex: none;
      width: 72px;
      overflow: hidden;
      border-radius: var(--radius-m);
    }

    .intro {
      margin-bottom: 20px;
    }

    @media (max-width: 599px) {
      .row:has(al-product-photo) .tag {
        margin-left: 88px;
      }
    }
  `,
  template: `
    @if (menu.failed()) {
      <p>No pudimos cargar tu menú.</p>
      <button type="button" class="button" (click)="menu.reload()">Reintentar</button>
    } @else if (store.supplies().length === 0) {
      <p class="intro">Primero agrega lo que usas para preparar.</p>
      <a class="button" routerLink="/administrar/insumos">Ir a Existencias</a>
    } @else {
      <p class="intro">Pon más o menos cuánto lleva cada uno. No tiene que ser exacto.</p>
      @for (section of sections(); track section.id) {
        <section>
          <h2 class="title">{{ section.name }}</h2>
          <ul class="list pairs">
            @for (row of section.rows; track row.owner.id) {
              <li>
                <button type="button" class="row key" (click)="open.set(row.owner)">
                  @if (row.photo; as product) {
                    <al-product-photo
                      [photosUrl]="menu.catalog().photosUrl"
                      [photoId]="product.photoId"
                      [color]="product.photoColor"
                      [drawing]="menu.drawingOf(product)"
                      [name]="product.name"
                    />
                  }
                  <span class="main">
                    <strong>{{ row.owner.name }}</strong>
                    <span class="soft">{{ row.summary }}</span>
                  </span>
                  @if (row.tag) {
                    <span class="tag" [class.attention]="row.attention">{{ row.tag }}</span>
                  }
                </button>
              </li>
            }
          </ul>
        </section>
      }
    }
    @if (open(); as owner) {
      <al-sheet [heading]="owner.name" (closed)="open.set(null)">
        <app-recipe-form [owner]="owner" (finished)="open.set(null)" />
      </al-sheet>
    }
  `,
})
export class RecipesPage {
  protected readonly menu = inject(MenuStore);
  protected readonly store = inject(SuppliesStore);
  protected readonly open = signal<RecipeOwner | null>(null);

  protected readonly sections = computed(() => [
    ...this.menu
      .sections()
      .filter((section) => section.products.length > 0)
      .map((section) => ({
        id: section.category.id,
        name: section.category.name,
        rows: section.products.map((product) => this.describeProduct(product)),
      })),
    ...this.usedGroups().map((group) => ({
      id: group.id,
      name: group.name,
      rows: this.describeOptions(group),
    })),
  ]);

  /** Las opciones que hoy salen en algún producto. */
  private readonly usedGroups = computed(() => {
    const used = new Set(
      this.menu
        .sections()
        .flatMap((section) => section.products)
        .flatMap((product) => product.optionGroupIds),
    );
    return this.menu.catalog().optionGroups.filter((group) => group.active && used.has(group.id));
  });

  private describeProduct(product: AdminProduct) {
    const { productRecipes, servings } = this.store.content();
    const lines = linesOf(productRecipes, product.id);
    const enough = servings.find((entry) => entry.productId === product.id);
    return {
      owner: {
        kind: 'products',
        id: product.id,
        name: product.name,
        hint: 'Lo que lleva siempre, sin contar las opciones.',
        lines,
      } satisfies RecipeOwner,
      photo: product,
      summary: this.summaryOf(lines),
      tag:
        lines.length === 0
          ? 'Sin cantidades'
          : enough
            ? `Alcanza para aprox. ${enough.count.toLocaleString('es-MX')}`
            : null,
      attention: enough?.count === 0,
    };
  }

  private describeOptions(group: AdminOptionGroup) {
    const { optionRecipes } = this.store.content();
    return group.options.flatMap((option) => {
      if (option.id === null) {
        return [];
      }

      const lines = linesOf(optionRecipes, option.id);
      const removes = group.kind === 'remove';
      const summary = this.summaryOf(lines);
      return {
        owner: {
          kind: 'options',
          id: option.id,
          name: optionLabel({ name: option.name, kind: group.kind }),
          hint: removes
            ? 'Lo que se deja de usar cuando lo piden así.'
            : 'Lo que se agrega cuando lo piden así.',
          lines,
        } satisfies RecipeOwner,
        photo: null,
        summary: removes && lines.length > 0 ? `Menos ${summary}` : summary,
        tag: null,
        attention: false,
      };
    });
  }

  private summaryOf(lines: readonly RecipeAmount[]): string {
    return lines
      .flatMap(({ supplyId, quantity }) => {
        const supply = this.store.supply(supplyId);
        return supply ? [`${supply.name}, ${formatQuantity(quantity, supply.unit)}`] : [];
      })
      .join('; ');
  }
}

const linesOf = (
  recipes: readonly { readonly ownerId: string; readonly lines: readonly RecipeAmount[] }[],
  ownerId: string,
): readonly RecipeAmount[] => recipes.find((recipe) => recipe.ownerId === ownerId)?.lines ?? [];
