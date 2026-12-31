import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { copyText, formatMoney, Icon, Product } from 'shared';
import { MenuList } from '../menu/menu-list';
import { ProductSheet } from '../menu/product-sheet';
import { Cart, MAX_ITEMS } from '../pickup/cart';
import { CartBar } from '../pickup/cart-bar';
import { CartSheet } from '../pickup/cart-sheet';
import { READ_PHONE } from '../notices/phone';
import { canGoBack } from './can-go-back';
import { directionsUrl } from './directions';
import { distanceText } from './distance';
import { Explorer } from './explorer';
import { StoreCover } from './store-cover';
import { StoreLogo } from './store-logo';
import { listStore } from './store-status';
import { StoreWhere } from './store-where';
import { StoreCard, StorePageData } from './store.types';

const MINUTE_MS = 60_000;

/** Lo que se queda a la vista el aviso de que ya se copió. */
const COPIED_MS = 4000;

/** Una tienda: si está abierta, cómo llegar y su menú con precios. Si recibe pedidos por la app, aquí se ordena. */
@Component({
  selector: 'app-store-page',
  imports: [CartBar, CartSheet, Icon, MenuList, ProductSheet, StoreCover, StoreLogo, StoreWhere],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './store-page.css',
  template: `
    <div class="hero">
      <app-store-cover
        sizes="(max-width: 1180px) 100vw, 1180px"
        style="view-transition-name: portada"
        [store]="store()"
      />
      <button type="button" class="key round" (click)="back()">
        <al-icon name="back" [size]="24" /><span>Regresar</span>
      </button>
      <button type="button" class="key round share" (click)="share()">
        <al-icon name="share" [size]="24" /><span>Compartir</span>
      </button>
    </div>
    <main>
      <header>
        <app-store-logo [store]="store()" [size]="88" />
        <p class="status" [class.open]="listed().status.open">{{ listed().status.text }}</p>
        <h1>{{ store().name }}</h1>
        <p class="facts">
          @if (listed().km; as km) {
            <span>{{ far(km) }}</span>
          }
          <span>{{ store().address }}, {{ store().city }}</span>
        </p>
        <div class="actions">
          <a
            class="button"
            target="_blank"
            rel="noopener"
            [class.button-primary]="!receives()"
            [href]="directions()"
          >
            <al-icon name="pin" [size]="24" /> Cómo llegar
          </a>
          @if (details()?.phone; as phone) {
            <a class="button" [href]="'tel:+52' + phone">
              <al-icon name="phone" [size]="24" /> Llamar
            </a>
          }
        </div>
        @if (copied(); as text) {
          <p class="copied" role="status">{{ text }}</p>
        }
      </header>
      <section class="menu" aria-labelledby="menu">
        <h2 id="menu">Menú</h2>
        @if (details(); as details) {
          @if (details.menu.products.length > 0) {
            <p class="how" [class.app]="receives()">{{ how() }}</p>
            <app-menu-list
              [adds]="receives()"
              [catalog]="details.menu"
              [photosUrl]="store().photosUrl"
              (picked)="chosen.set($event)"
            />
          } @else {
            <p>Por ahora no hay nada disponible.</p>
          }
        } @else if (problem(); as text) {
          <p role="alert">{{ text }}</p>
          <button type="button" class="button" (click)="retried.emit()">Reintentar</button>
        } @else {
          <div class="loading" role="status">
            <span>Cargando el menú…</span>
            @for (one of [1, 2, 3, 4]; track one) {
              <i></i>
            }
          </div>
        }
      </section>
      <app-store-where [store]="store()" />
    </main>
    @if (chosen(); as product) {
      @if (details(); as details) {
        <app-product-sheet
          #sheet
          [product]="product"
          [catalog]="details.menu"
          [photosUrl]="store().photosUrl"
          (closed)="chosen.set(null)"
        >
          @if (receives()) {
            @if (cart.full()) {
              <p class="full">Caben hasta {{ most }} productos por pedido.</p>
            }
            <div class="sheet-foot">
              <button
                type="button"
                class="button button-primary"
                [disabled]="cart.full()"
                (click)="add(product, sheet.chosen())"
              >
                Agregar {{ money(sheet.price()) }}
              </button>
            </div>
          } @else {
            <div class="sheet-foot">
              <p class="cost">
                <span
                  >Cuesta <strong>{{ money(sheet.price()) }}</strong></span
                >
                <span>Pídelo en el mostrador</span>
              </p>
            </div>
          }
        </app-product-sheet>
      }
    }
    @if (details(); as details) {
      @if (receives() && cart.count() > 0) {
        <app-cart-bar (opened)="reviewing.set(true)" />
      }
      @if (reviewing()) {
        <app-cart-sheet
          [store]="store()"
          [catalog]="details.menu"
          [phone]="details.phone"
          (stale)="retried.emit()"
          (closed)="reviewing.set(false)"
        />
      }
    }
  `,
})
export class StorePage {
  readonly store = input.required<StoreCard>();

  /** Nulo mientras llega: lo que ya se sabía de la tienda se ve desde antes. */
  readonly details = input.required<StorePageData | null>();
  readonly problem = input<string | null>(null);
  readonly retried = output();

  protected readonly cart = inject(Cart);
  private readonly explorer = inject(Explorer);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly phone = inject(READ_PHONE)();
  private readonly time = signal(Date.now());
  private timer: ReturnType<typeof setTimeout> | undefined;
  protected readonly listed = computed(() =>
    listStore(
      { store: this.store(), matches: [] },
      this.explorer.zone()?.here ?? null,
      this.time(),
    ),
  );
  protected readonly directions = computed(() => directionsUrl(this.store(), this.phone));

  /** Lo que está abierto es de esta tienda: si cambia, se cierra. Que se actualice su menú no lo cierra. */
  private readonly slug = computed(() => this.store().slug);
  protected readonly chosen = linkedSignal<string, Product | null>({
    source: this.slug,
    computation: () => null,
  });
  protected readonly reviewing = linkedSignal<string, boolean>({
    source: this.slug,
    computation: () => false,
  });
  protected readonly most = MAX_ITEMS;

  /** Acepta pedidos por la app y ahora hay quien los conteste. */
  protected readonly receives = computed(
    () => this.store().takesOrders && this.details()?.receiving === true,
  );
  protected readonly how = computed(() =>
    this.receives()
      ? 'Pide desde aquí, pasa a recoger y paga en la tienda.'
      : this.store().takesOrders
        ? 'Ahorita no están recibiendo pedidos por la app. Mira qué se te antoja y pídelo en el mostrador.'
        : 'Mira qué se te antoja y pídelo en el mostrador.',
  );
  protected readonly copied = signal<string | null>(null);
  protected readonly money = formatMoney;
  protected readonly far = distanceText;

  constructor() {
    const title = inject(Title);
    effect(() => {
      title.setTitle(this.store().name);
    });
    effect(() => {
      const menu = this.details()?.menu;
      if (menu !== undefined) {
        this.cart.open(this.store().slug, menu);
      }
    });
    const clock = setInterval(() => {
      this.time.set(Date.now());
    }, MINUTE_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(clock);
      clearTimeout(this.timer);
    });
  }

  protected add(product: Product, optionIds: readonly string[]): void {
    this.cart.add(product, optionIds);
    this.chosen.set(null);
  }

  /** A donde estaba, con su búsqueda. Quien llegó por un enlace va a la portada. */
  protected back(): void {
    if (canGoBack(this.location)) {
      this.location.back();
    } else {
      void this.router.navigate(['/']);
    }
  }

  protected async share(): Promise<void> {
    const url = new URL(`/${this.store().slug}`, document.baseURI).href;
    if ('share' in navigator) {
      // Cerrar la hoja de compartir también llega aquí: no hay nada que avisar.
      await navigator.share({ title: this.store().name, url }).catch(() => undefined);
      return;
    }

    this.copied.set((await copyText(url)) ? 'Enlace copiado' : url);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.copied.set(null);
    }, COPIED_MS);
  }
}
