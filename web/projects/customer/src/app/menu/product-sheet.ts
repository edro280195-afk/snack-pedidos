import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import {
  Catalog,
  defaultChoice,
  groupsOf,
  OptionPicker,
  priceOf,
  Product,
  ProductPhoto,
  readChoice,
  Sheet,
} from 'shared';
import { drawingOf } from './menu-list';

/** Un producto con sus opciones. Lo que se puede hacer con él lo pone quien lo abre. */
@Component({
  selector: 'app-product-sheet',
  imports: [OptionPicker, ProductPhoto, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* De orilla a orilla: lo primero que se ve es el antojo. */
    al-product-photo {
      --photo-height: clamp(170px, 34dvh, 300px);
      --photo-ratio: auto;

      margin: 0 calc(-1 * var(--sheet-side, 0px)) 20px;
    }
  `,
  template: `
    <al-sheet [heading]="product().name" (closed)="closed.emit()">
      <al-product-photo
        sizes="(max-width: 599px) 100vw, 560px"
        [photosUrl]="photosUrl()"
        [photoId]="product().photoId"
        [color]="product().photoColor"
        [drawing]="drawing()"
        [name]="product().name"
      />
      @if (groups().length > 0) {
        <al-option-picker [groups]="groups()" [(chosen)]="chosen" />
      }
      <ng-content />
    </al-sheet>
  `,
})
export class ProductSheet {
  readonly product = input.required<Product>();
  readonly catalog = input.required<Catalog>();
  readonly photosUrl = input.required<string>();
  readonly closed = output();

  protected readonly groups = computed(() => groupsOf(this.product(), this.catalog()));
  protected readonly drawing = computed(() => drawingOf(this.product(), this.catalog()));
  readonly chosen = linkedSignal(() => defaultChoice(this.groups()));
  readonly price = computed(() =>
    priceOf(this.product(), readChoice(this.groups(), this.chosen())),
  );
}
