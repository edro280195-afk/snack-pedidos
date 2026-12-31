import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { Catalog, Product } from 'shared';
import { MenuList } from '../menu/menu-list';
import { OrderLink } from '../order/order-api';
import { AddSheet } from './add-sheet';

/** Los que se ven sin tener que abrir el menú completo. */
const FIRST = 4;

/** "¿Se te antojó algo más?" El menú de la tienda, con foto. */
@Component({
  selector: 'app-add-more',
  imports: [AddSheet, MenuList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    h2 {
      margin-bottom: 14px;
      font-size: 26px;
    }
  `,
  template: `
    <h2>¿Se te antojó algo más?</h2>
    <app-menu-list
      [adds]="true"
      [catalog]="catalog()"
      [photosUrl]="photosUrl()"
      [first]="catalog().products.length > FIRST ? FIRST : Infinity"
      (picked)="chosen.set($event)"
    />
    @if (chosen(); as product) {
      <app-add-sheet
        [link]="link()"
        [product]="product"
        [catalog]="catalog()"
        [photosUrl]="photosUrl()"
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

  protected readonly chosen = signal<Product | null>(null);
  protected readonly FIRST = FIRST;
  protected readonly Infinity = Infinity;

  protected onSent(): void {
    this.chosen.set(null);
    this.sent.emit();
  }
}
