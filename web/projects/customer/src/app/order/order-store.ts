import { HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Catalog } from 'shared';
import { LiveOrder } from './live-order';
import { OrderApi, OrderLink } from './order-api';
import { OrderPageData } from './order-page.types';

const POLL_MS = 15_000;

/** Con otros signos no es un enlace nuestro, y el servidor lo bloquea sin decir que no existe. */
const LINK_PART = /^[\w-]+$/;

/** El pedido de la página, siempre al día: en vivo, al volver a la pestaña y, si no hay de otra, cada 15 segundos. */
@Injectable()
export class OrderStore {
  private readonly api = inject(OrderApi);
  private readonly live = inject(LiveOrder);
  private readonly current = signal<OrderPageData | null>(null);
  private readonly menu = signal<{ readonly revision: number; readonly catalog: Catalog } | null>(
    null,
  );
  private readonly offset = signal(0);
  private readonly lost = signal(false);
  private readonly missing = signal(false);
  private link: OrderLink | null = null;
  private isLive = false;
  private turn = 0;
  private stop: (() => void) | null = null;

  readonly page = this.current.asReadonly();
  readonly order = computed(() => this.current()?.order ?? null);
  readonly pickup = computed(() => this.current()?.pickup ?? null);
  readonly store = computed(() => this.current()?.store ?? null);

  /** Lo que hay que sumarle al reloj de este celular para tener la hora de la tienda. */
  readonly clockOffset = this.offset.asReadonly();
  readonly notFound = this.missing.asReadonly();

  /** No se pudo consultar. Se sigue mostrando lo último que se supo. */
  readonly offline = this.lost.asReadonly();

  /** Para pedir algo más. Vacío si ya no se puede. */
  readonly catalog = computed(() =>
    this.current()?.canAddMore === true ? (this.menu()?.catalog ?? null) : null,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop?.());
  }

  get openLink(): OrderLink {
    if (this.link === null) {
      throw new Error('Todavía no se abre ningún pedido.');
    }

    return this.link;
  }

  /** Al tocar un aviso de otro pedido, la misma página cambia de pedido. */
  open(link: OrderLink): void {
    this.stop?.();
    this.stop = null;
    this.link = link;
    this.current.set(null);
    this.menu.set(null);
    this.missing.set(false);
    this.lost.set(false);
    this.isLive = false;
    if (!LINK_PART.test(link.business) || !LINK_PART.test(link.token)) {
      this.missing.set(true);
      return;
    }

    void this.reload();

    let isOpen = true;
    const disconnect = this.live.connect(link, {
      changed: ({ reload, ahead }) => {
        if (reload) {
          void this.reload();
        } else if (ahead !== null) {
          this.moveTo(ahead);
        }
      },
      connected: (connected) => {
        // Al volver, lo que cambió mientras tanto no se vuelve a avisar. Al perderse, se sabe de una vez si hay internet.
        if (isOpen && connected !== this.isLive) {
          this.isLive = connected;
          void this.reload();
        }
      },
    });
    const timer = setInterval(() => {
      if (!this.isLive) {
        void this.reload();
      }
    }, POLL_MS);

    // El celular sabe antes que nadie que se quedó sin señal, o que ya volvió.
    const onNetwork = (): void => void this.reload();
    window.addEventListener('offline', onNetwork);
    window.addEventListener('online', onNetwork);

    // Con la pantalla apagada el teléfono corta la conexión sin decirlo.
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') {
        void this.reload();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    this.stop = () => {
      isOpen = false;
      disconnect();
      clearInterval(timer);
      window.removeEventListener('offline', onNetwork);
      window.removeEventListener('online', onNetwork);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }

  async reload(): Promise<void> {
    const link = this.openLink;
    const turn = ++this.turn;
    try {
      const page = await this.api.read(link, this.menu()?.revision ?? null);

      // Una respuesta que llega tarde no tapa a una más nueva, ni a la de otro pedido.
      if (turn !== this.turn) {
        return;
      }

      if (page.menu !== null) {
        this.menu.set({ revision: page.menuRevision, catalog: page.menu });
      }

      this.offset.set(Date.parse(page.serverTime) - Date.now());
      this.current.set(page);
      this.lost.set(false);
    } catch (error) {
      if (turn !== this.turn) {
        return;
      }

      if (error instanceof HttpErrorResponse && error.status === 404) {
        this.stop?.();
        this.stop = null;
        this.missing.set(true);
      } else {
        this.lost.set(true);
      }
    }
  }

  private moveTo(ahead: number): void {
    this.current.update((page) =>
      page?.order ? { ...page, order: { ...page.order, ahead } } : page,
    );
  }
}
