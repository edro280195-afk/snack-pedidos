import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  Catalog,
  describeOptions,
  formatMoney,
  formatPhone,
  Icon,
  ProductPhoto,
  readPhone,
  Sheet,
} from 'shared';
import { StoreCard } from '../explore/store.types';
import { drawingOf } from '../menu/menu-list';
import { lastOrder, rememberOrder } from '../order/last-order';
import { OrderApi, problemCode, problemText } from '../order/order-api';
import { Cart } from './cart';

/** Lo que puso la última vez. Se queda en su celular. */
const NAME = 'antojo:nombre';
const PHONE = 'antojo:telefono';

const remembered = (key: string): string => localStorage.getItem(key) ?? '';

/** Lo que cambió en la tienda mientras escogía: hay que volver a leer su menú. */
const STALE = new Set([
  'prices_changed',
  'product_not_found',
  'product_sold_out',
  'option_not_found',
  'options_invalid',
  'pickups_off',
  'pickups_away',
]);

/** El pedido antes de mandarlo: dónde se recoge, qué lleva, cuánto es y a quién se le paga. */
@Component({
  selector: 'app-cart-sheet',
  imports: [Icon, ProductPhoto, RouterLink, Sheet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './cart-sheet.css',
  template: `
    <al-sheet heading="Tu pedido" (closed)="close()">
      <div class="where">
        <al-icon name="pin" [size]="28" />
        <p>
          Recoges en <strong>{{ store().name }}</strong><br />{{ store().address }},
          {{ store().city }}
        </p>
      </div>
      @if (cart.gone().length > 0) {
        <p class="gone" role="status">Ya no hay {{ cart.gone().join(', ') }}.</p>
      }
      <ul>
        @for (line of cart.lines(); track line.key) {
          <li>
            <al-product-photo
              sizes="76px"
              [photosUrl]="store().photosUrl"
              [photoId]="line.product.photoId"
              [color]="line.product.photoColor"
              [drawing]="drawingOf(line.product, catalog())"
              [name]="line.product.name"
            />
            <p class="name">
              {{ line.product.name }}
              @if (line.options.length > 0) {
                <small>{{ describe(line.options) }}</small>
              }
            </p>
            <div class="quantity" role="group" [attr.aria-label]="line.product.name">
              <button
                type="button"
                class="key"
                [attr.aria-label]="line.quantity === 1 ? 'Quitar' : 'Uno menos'"
                [disabled]="busy()"
                (click)="less(line.key)"
              >
                <al-icon [name]="line.quantity === 1 ? 'close' : 'minus'" [size]="22" />
              </button>
              <output>{{ line.quantity }}</output>
              <button
                type="button"
                class="key"
                aria-label="Uno más"
                [disabled]="busy() || cart.full()"
                (click)="cart.change(line.key, 1)"
              >
                <al-icon name="plus" [size]="22" />
              </button>
            </div>
            <p class="price">{{ money(line.price) }}</p>
          </li>
        }
      </ul>
      <label class="field">
        ¿A nombre de quién?
        <input
          #nameField
          class="input"
          name="customer"
          autocomplete="given-name"
          maxlength="40"
          placeholder="Tu nombre"
          [value]="name()"
          [attr.aria-invalid]="missesName()"
          (input)="name.set(nameField.value)"
        />
      </label>
      @if (missesName()) {
        <p class="problem" role="alert">Escribe tu nombre para saber de quién es.</p>
      }
      <label class="field">
        Tu teléfono
        <input
          #phoneField
          class="input"
          type="tel"
          name="phone"
          inputmode="tel"
          autocomplete="tel-national"
          maxlength="20"
          placeholder="10 números"
          aria-describedby="phone-why"
          [value]="phoneText()"
          [attr.aria-invalid]="missesPhone()"
          (input)="phoneText.set(phoneField.value)"
        />
      </label>
      @if (missesPhone()) {
        <p class="problem" role="alert">Escribe tu teléfono de 10 números.</p>
      }
      <p id="phone-why" class="why">
        La tienda te puede marcar para confirmar tu pedido. Contesta, o no lo van a preparar. Tu
        número se borra al cerrar el día.
      </p>
      <p class="seller">
        {{ store().name }} prepara tu pedido y ahí le pagas al recogerlo.
        @if (phone(); as number) {
          Su teléfono es <a [href]="'tel:+52' + number">{{ written(number) }}</a>.
        }
        <a [routerLink]="['/', store().slug, 'privacidad']">Qué hacemos con tus datos</a>
      </p>
      @if (problem(); as text) {
        <div class="problem" role="alert">
          {{ text }}
          @if (other(); as token) {
            <a class="button" [routerLink]="['/', store().slug, 'p', token]">Ver mi pedido</a>
          }
        </div>
      }
      <div class="sheet-foot">
        <button
          type="button"
          class="button button-primary"
          [disabled]="busy() || cart.count() === 0"
          (click)="send()"
        >
          {{ busy() ? 'Mandando…' : 'Pedir por ' + money(cart.total()) }}
        </button>
      </div>
    </al-sheet>
  `,
})
export class CartSheet {
  readonly store = input.required<StoreCard>();
  readonly catalog = input.required<Catalog>();
  readonly phone = input.required<string | null>();
  readonly closed = output();

  /** El menú que tiene este celular ya no es el de la tienda. */
  readonly stale = output();

  protected readonly cart = inject(Cart);
  private readonly api = inject(OrderApi);
  private readonly router = inject(Router);
  private readonly nameField = viewChild.required<ElementRef<HTMLInputElement>>('nameField');
  private readonly phoneField = viewChild.required<ElementRef<HTMLInputElement>>('phoneField');

  protected readonly name = signal(remembered(NAME));
  protected readonly phoneText = signal(remembered(PHONE));

  /** Hasta que quiere mandarlo no se le corrige nada. */
  private readonly asked = signal(false);
  protected readonly missesName = computed(() => this.asked() && this.name().trim() === '');
  protected readonly missesPhone = computed(
    () => this.asked() && readPhone(this.phoneText()) === null,
  );
  protected readonly busy = signal(false);
  protected readonly problem = signal<string | null>(null);

  /** El que ya tiene en esta tienda, si por eso no se pudo. */
  protected readonly other = signal<string | null>(null);
  protected readonly money = formatMoney;
  protected readonly written = formatPhone;
  protected readonly describe = describeOptions;
  protected readonly drawingOf = drawingOf;

  protected close(): void {
    if (!this.busy()) {
      this.closed.emit();
    }
  }

  protected less(key: string): void {
    this.cart.change(key, -1);
    if (this.cart.count() === 0) {
      this.closed.emit();
    }
  }

  protected async send(): Promise<void> {
    this.asked.set(true);
    const [customerName, phone] = [this.name().trim(), readPhone(this.phoneText())];
    if (customerName === '' || phone === null) {
      (customerName === '' ? this.nameField() : this.phoneField()).nativeElement.focus();
      return;
    }

    const business = this.store().slug;
    this.busy.set(true);
    this.problem.set(null);
    this.other.set(null);
    try {
      const token = await this.api.placePickup(business, {
        requestId: this.cart.requestId,
        customerName,
        phone,
        items: this.cart
          .lines()
          .flatMap(({ product, optionIds, quantity }) =>
            Array.from({ length: quantity }, () => ({ productId: product.id, optionIds })),
          ),
        total: this.cart.total(),
      });
      localStorage.setItem(NAME, customerName);
      localStorage.setItem(PHONE, formatPhone(phone));
      rememberOrder({ business, token }, this.store().name);
      await this.router.navigate(['/', business, 'p', token]);
      this.cart.sent(token); // Hasta aquí, para no ver la hoja vacía mientras abre su pedido.
    } catch (error) {
      const code = problemCode(error);
      this.problem.set(problemText(error));
      if (code === 'pickup_in_progress') {
        this.other.set(lastOrder(business)?.token ?? null);
      } else if (code !== null && STALE.has(code)) {
        this.stale.emit();
      }
    } finally {
      this.busy.set(false);
    }
  }
}
