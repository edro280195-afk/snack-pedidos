import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { Product, Sheet } from 'shared';
import { readProblem } from '../api/problem';
import { ItemPhoto } from '../shop/item-photo';
import { ShopStore } from '../shop/shop-store';
import { ProblemNote } from '../ui/problem-note';

/** Cocina es quien primero sabe que algo se acabó. */
@Component({
  selector: 'app-sold-out-sheet',
  imports: [ItemPhoto, ProblemNote, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    ul {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
      gap: 10px;
      margin: 16px 0 0;
      padding: 0;
      list-style: none;
    }

    li button {
      display: flex;
      align-items: center;
      gap: 14px;
      width: 100%;
      min-height: 80px;
      padding: 10px 14px;
      border-radius: var(--radius-m);
      background: var(--agua-suave);
      font-size: 19px;
      font-weight: 700;
      line-height: 1.2;
      text-align: left;
    }

    li span {
      flex: 1;
    }

    li small {
      font-size: 17px;
      font-weight: 700;
    }

    .off {
      background: var(--tinta);
      color: var(--blanco);
    }
  `,
  template: `
    <al-sheet [wide]="true" heading="¿Qué se acabó?" (closed)="closed.emit()">
      <p>Toca lo que se acabó. Tócalo otra vez cuando ya haya.</p>
      <app-problem-note [message]="problem()" />
      <ul>
        @for (product of products(); track product.id) {
          <li>
            <button
              type="button"
              [class.off]="!product.available"
              [attr.aria-pressed]="!product.available"
              (click)="toggle(product)"
            >
              <app-item-photo [item]="product" />
              <span>{{ product.name }}</span>
              @if (!product.available) {
                <small>Agotado</small>
              }
            </button>
          </li>
        }
      </ul>
    </al-sheet>
  `,
})
export class SoldOutSheet {
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  protected readonly problem = signal<string | null>(null);

  /** En el orden del menú, para encontrarlos donde siempre. */
  protected readonly products = computed(() => {
    const catalog = this.shop.state()?.catalog;
    return (catalog?.categories ?? []).flatMap((category) =>
      (catalog?.products ?? []).filter((product) => product.categoryId === category.id),
    );
  });

  /** Cada toque cuenta, aunque el anterior todavía se esté guardando: se mandan en orden. */
  protected async toggle({ id }: Product): Promise<void> {
    // Como está ahora, no como estaba al pintarse el botón.
    const product = this.products().find((one) => one.id === id);
    if (!product) {
      return;
    }

    this.problem.set(null);
    try {
      await this.shop.send({
        type: 'product.setAvailable',
        payload: { productId: id, available: !product.available },
      });
    } catch (error: unknown) {
      this.problem.set(readProblem(error).message);
    }
  }
}
