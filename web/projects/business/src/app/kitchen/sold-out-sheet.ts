import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { Product } from 'shared';
import { ItemPhoto } from '../shop/item-photo';
import { ShopStore } from '../shop/shop-store';
import { Action } from '../ui/action';
import { ProblemNote } from '../ui/problem-note';
import { Sheet } from '../ui/sheet';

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
    <app-sheet [wide]="true" heading="¿Qué se acabó?" (closed)="closed.emit()">
      <p>Toca lo que se acabó. Tócalo otra vez cuando ya haya.</p>
      <app-problem-note [message]="action.problem()" />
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
    </app-sheet>
  `,
})
export class SoldOutSheet {
  readonly closed = output();

  private readonly shop = inject(ShopStore);
  protected readonly action = new Action();

  /** En el orden del menú, para encontrarlos donde siempre. */
  protected readonly products = computed(() => {
    const catalog = this.shop.state()?.catalog;
    return (catalog?.categories ?? []).flatMap((category) =>
      (catalog?.products ?? []).filter((product) => product.categoryId === category.id),
    );
  });

  protected async toggle(product: Product): Promise<void> {
    await this.action.run(async () => {
      await this.shop.send({
        type: 'product.setAvailable',
        payload: { productId: product.id, available: !product.available },
      });
    });
  }
}
