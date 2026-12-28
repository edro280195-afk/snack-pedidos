import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  Catalog,
  defaultChoice,
  formatMoney,
  groupsOf,
  OptionPicker,
  priceOf,
  Product,
  ProductPhoto,
  readChoice,
  Sheet,
} from 'shared';
import { OrderApi, OrderLink, problemText } from '../order/order-api';

/** Confirma antes de pedir: aquí ya se trata de dinero. */
@Component({
  selector: 'app-add-sheet',
  imports: [OptionPicker, ProductPhoto, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    al-product-photo {
      width: 140px;
      margin-bottom: 16px;
      border-radius: var(--radius-m);
    }

    .note {
      margin-top: 20px;
    }

    .button-primary {
      width: 100%;
      min-height: 64px;
      margin-top: 14px;
    }

    [role='alert'] {
      margin-top: 14px;
      color: var(--rojo);
      font-weight: 700;
    }
  `,
  template: `
    <al-sheet [heading]="product().name" (closed)="closed.emit()">
      <al-product-photo
        sizes="140px"
        [photosUrl]="photosUrl()"
        [photoId]="product().photoId"
        [color]="product().photoColor"
        [drawing]="drawing()"
        [name]="product().name"
      />
      @if (groups().length > 0) {
        <al-option-picker [groups]="groups()" [(chosen)]="chosen" />
      }
      <p class="note">Cocina lo revisa primero. Lo pagas al recoger.</p>
      @if (problem(); as text) {
        <p role="alert">{{ text }}</p>
      }
      <button type="button" class="button button-primary" [disabled]="busy()" (click)="send()">
        Pedir {{ money(price()) }}
      </button>
    </al-sheet>
  `,
})
export class AddSheet {
  readonly link = input.required<OrderLink>();
  readonly product = input.required<Product>();
  readonly catalog = input.required<Catalog>();
  readonly photosUrl = input.required<string>();
  readonly drawing = input.required<string>();
  readonly sent = output();
  readonly closed = output();

  private readonly api = inject(OrderApi);

  /** El mismo mientras la hoja siga abierta: si se corta la señal y toca otra vez, no lo pide doble. */
  private readonly requestId = crypto.randomUUID();
  protected readonly groups = computed(() => groupsOf(this.product(), this.catalog()));
  protected readonly chosen = linkedSignal(() => defaultChoice(this.groups()));
  protected readonly price = computed(() =>
    priceOf(this.product(), readChoice(this.groups(), this.chosen())),
  );
  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly money = formatMoney;

  protected async send(): Promise<void> {
    this.busy.set(true);
    this.problem.set(null);
    try {
      await this.api.askForMore(this.link(), {
        requestId: this.requestId,
        productId: this.product().id,
        optionIds: this.chosen(),
      });
      this.sent.emit();
    } catch (error) {
      this.problem.set(problemText(error));
    } finally {
      this.busy.set(false);
    }
  }
}
