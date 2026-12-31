import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { Explorer } from '../explore/explorer';
import { useRefresh } from '../explore/refresh';
import { StoreApi } from '../explore/store-api';
import { StorePage } from '../explore/store-page';
import { StoreCard, StorePageData } from '../explore/store.types';
import { StoreHours } from '../hours/store-hours';
import { NoticePage } from '../notice-page/notice-page';
import { lastOrder } from '../order/last-order';
import { OrderApi, problemText } from '../order/order-api';
import { useIconCode } from './icon-code';

/**
 * La dirección de una tienda. Si decidió aparecer en Antojo Listo, su página. También es lo que abren los iconos que se
 * guardaron cuando cada tienda tenía el suyo: esos traen un pedido y van directo al más reciente.
 */
@Component({
  selector: 'app-store-home',
  imports: [NoticePage, StoreHours, StorePage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .hours {
      width: 100%;
      max-width: 420px;
    }

    .opening {
      display: grid;
      place-items: center;
      min-height: 100dvh;
      font-size: 20px;
      font-weight: 700;
    }
  `,
  template: `
    @if (card(); as store) {
      <app-store-page
        [store]="store"
        [details]="page()"
        [problem]="problem()"
        (retried)="enter()"
      />
    } @else if (problem(); as text) {
      <app-notice-page heading="No pudimos abrir la tienda" [message]="text">
        <button type="button" class="button" (click)="enter()">Reintentar</button>
      </app-notice-page>
    } @else if (empty()) {
      <app-notice-page
        heading="Escanea el QR de tu pedido"
        message="Aquí verás cuánto falta y te avisaremos cuando esté listo."
      >
        <app-store-hours class="hours" [business]="business()" />
      </app-notice-page>
    } @else {
      <p class="opening" role="status">Abriendo…</p>
    }
  `,
})
export class StoreHome {
  readonly business = input.required<string>();

  /** Vienen en la dirección de los iconos viejos. */
  readonly pedido = input<string>();
  readonly enlace = input<string>();

  private readonly api = inject(OrderApi);
  private readonly stores = inject(StoreApi);
  private readonly router = inject(Router);
  private readonly explorer = inject(Explorer);
  protected readonly page = signal<StorePageData | null>(null);

  /** Quien viene de la lista ya la vio: se abre al instante y el menú llega después. */
  private readonly known = signal<StoreCard | null>(null);
  protected readonly card = computed(() => this.page()?.store ?? this.known());
  protected readonly problem = signal<string | null>(null);
  protected readonly empty = signal(false);

  constructor() {
    useRefresh(() => void this.refresh());
    effect(() => {
      // Con "atrás" se puede saltar de una tienda a otra sin pasar por la lista: nada de la anterior se queda.
      const business = this.business();
      untracked(() => {
        this.page.set(null);
        this.empty.set(false);
        this.known.set(this.pedido() === undefined ? this.explorer.known(business) : null);
        void this.enter();
      });
    });
  }

  /** Cada minuto se vuelve a ver qué hay y si siguen recibiendo pedidos. Sin señal, sirve lo que ya se veía. */
  private async refresh(): Promise<void> {
    if (this.page() !== null) {
      const business = this.business();
      const page = await this.stores.page(business).catch(() => null);
      if (page !== null && business === this.business()) {
        this.page.set(page);
      }
    }
  }

  protected async enter(): Promise<void> {
    this.problem.set(null);
    if (this.pedido() === undefined) {
      const business = this.business();
      try {
        const page = await this.stores.page(business);
        if (business !== this.business()) {
          return; // Ya está viendo otra.
        }

        this.page.set(page);
      } catch (error) {
        if (business === this.business()) {
          this.problem.set(problemText(error));
        }

        return;
      }
    }

    if (this.page() === null) {
      this.known.set(null); // Dejó de aparecer.
      await this.openOrder();
    }
  }

  private async openOrder(): Promise<void> {
    const code = this.enlace();
    if (code !== undefined) {
      await useIconCode(this.api, this.business(), code);
    }

    const token =
      (await this.api.latestOrder(this.business()).catch(() => null)) ??
      lastOrder(this.business())?.token ??
      this.pedido();
    if (token === undefined) {
      this.empty.set(true);
    } else {
      await this.router.navigate(['/', this.business(), 'p', token], { replaceUrl: true });
    }
  }
}
