import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { Catalog, formatMoney, Product } from 'shared';
import { ProductSheet } from '../menu/product-sheet';
import { OrderApi, OrderLink, problemText } from '../order/order-api';

/** Confirma antes de pedir: aquí ya se trata de dinero. */
@Component({
  selector: 'app-add-sheet',
  imports: [ProductSheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .note {
      margin-top: 20px;
    }

    [role='alert'] {
      margin-top: 14px;
      color: var(--rojo);
      font-weight: 700;
    }
  `,
  template: `
    <app-product-sheet
      #sheet
      [product]="product()"
      [catalog]="catalog()"
      [photosUrl]="photosUrl()"
      (closed)="closed.emit()"
    >
      <p class="note">Cocina lo revisa primero. Lo pagas al recoger.</p>
      @if (problem(); as text) {
        <p role="alert">{{ text }}</p>
      }
      <div class="sheet-foot">
        <button
          type="button"
          class="button button-primary"
          [disabled]="busy()"
          (click)="send(sheet.chosen())"
        >
          Pedir {{ money(sheet.price()) }}
        </button>
      </div>
    </app-product-sheet>
  `,
})
export class AddSheet {
  readonly link = input.required<OrderLink>();
  readonly product = input.required<Product>();
  readonly catalog = input.required<Catalog>();
  readonly photosUrl = input.required<string>();
  readonly sent = output();
  readonly closed = output();

  private readonly api = inject(OrderApi);

  /** El mismo mientras la hoja siga abierta: si se corta la señal y toca otra vez, no lo pide doble. */
  private readonly requestId = crypto.randomUUID();
  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly money = formatMoney;

  protected async send(optionIds: readonly string[]): Promise<void> {
    this.busy.set(true);
    this.problem.set(null);
    try {
      await this.api.askForMore(this.link(), {
        requestId: this.requestId,
        productId: this.product().id,
        optionIds,
      });
      this.sent.emit();
    } catch (error) {
      this.problem.set(problemText(error));
    } finally {
      this.busy.set(false);
    }
  }
}
