import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api-base-url';
import type { StoreHoursData } from '../hours/store-hours';
import { OrderPageData } from './order-page.types';

/** Con mala señal una consulta puede quedarse esperando sin fin. */
const READ_TIMEOUT_MS = 10_000;

/** Tienda y pedido, tal como vienen en el enlace. La API los revisa juntos. */
export interface OrderLink {
  readonly business: string;
  readonly token: string;
}

export interface WantedPickup {
  /** Si se corta la señal y se repite, no se pide dos veces. */
  readonly requestId: string;
  readonly customerName: string;
  /** La tienda le marca para confirmar. */
  readonly phone: string;
  readonly items: readonly { readonly productId: string; readonly optionIds: readonly string[] }[];
  /** Lo que se le enseñó. Si la tienda cambió un precio, primero se le dice. */
  readonly total: number;
}

export interface MoreItem {
  /** Si se corta la señal y se repite, no se pide dos veces. */
  readonly requestId: string;
  readonly productId: string;
  readonly optionIds: readonly string[];
}

/** Las rutas de la página del cliente. Todas cuelgan de su tienda, igual que la cookie. */
@Injectable({ providedIn: 'root' })
export class OrderApi {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  /** @param knownMenu Versión del menú que ya tiene este celular. */
  read(link: OrderLink, knownMenu: number | null): Promise<OrderPageData> {
    return firstValueFrom(
      this.http.get<OrderPageData>(this.orderUrl(link), {
        withCredentials: true,
        timeout: READ_TIMEOUT_MS,
        params: knownMenu === null ? {} : { menu: knownMenu },
      }),
    );
  }

  /** Ordena para pasar a recoger. @returns El enlace para seguirlo. */
  async placePickup(business: string, pickup: WantedPickup): Promise<string> {
    const { token } = await this.post<{ readonly token: string }>(
      `${this.storeUrl(business)}/pickups`,
      pickup,
    );
    return token;
  }

  /** Se arrepintió antes de que la tienda contestara. */
  cancelPickup(link: OrderLink): Promise<unknown> {
    return this.post(`${this.orderUrl(link)}/cancel`, null);
  }

  askForMore(link: OrderLink, item: MoreItem): Promise<unknown> {
    return this.post(`${this.orderUrl(link)}/requests`, item);
  }

  subscribe(link: OrderLink, subscription: PushSubscriptionJSON): Promise<unknown> {
    const { endpoint, keys } = subscription;
    return this.post(`${this.orderUrl(link)}/push`, { endpoint, keys });
  }

  unsubscribe(link: OrderLink): Promise<unknown> {
    return firstValueFrom(
      this.http.delete(`${this.orderUrl(link)}/push`, { withCredentials: true }),
    );
  }

  /** Código de un solo uso para que el icono de inicio sea la misma persona que esta página. */
  async createInstallCode(link: OrderLink): Promise<string> {
    const { code } = await this.post<{ readonly code: string }>(
      `${this.orderUrl(link)}/install`,
      null,
    );
    return code;
  }

  useInstallCode(business: string, code: string): Promise<unknown> {
    return this.post(`${this.storeUrl(business)}/visitor`, { code });
  }

  /** @returns El último pedido que se siguió en este celular, o nulo si ya no hay ninguno. */
  async latestOrder(business: string): Promise<string | null> {
    try {
      const { token } = await firstValueFrom(
        this.http.get<{ readonly token: string }>(`${this.storeUrl(business)}/latest`, {
          withCredentials: true,
        }),
      );
      return token;
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        return null;
      }

      throw error;
    }
  }

  /** @returns Nulo si la tienda no ha puesto su horario. */
  readHours(business: string): Promise<StoreHoursData | null> {
    return firstValueFrom(
      this.http.get<StoreHoursData | null>(`${this.storeUrl(business)}/hours`, {
        withCredentials: true,
      }),
    );
  }

  manifestUrl(link: OrderLink, code: string | null): string {
    const query = new URLSearchParams({ order: link.token, ...(code === null ? {} : { code }) });
    return `${this.storeUrl(link.business)}/manifest?${query.toString()}`;
  }

  hubUrl(link: OrderLink): string {
    const query = new URLSearchParams({ business: link.business, order: link.token });
    return `${this.apiUrl}/hubs/public?${query.toString()}`;
  }

  private storeUrl(business: string): string {
    return `${this.apiUrl}/api/public/${encodeURIComponent(business)}`;
  }

  private orderUrl(link: OrderLink): string {
    return `${this.storeUrl(link.business)}/orders/${encodeURIComponent(link.token)}`;
  }

  private post<T>(url: string, body: unknown): Promise<T> {
    return firstValueFrom(this.http.post<T>(url, body, { withCredentials: true }));
  }
}

/** @returns El motivo, para decidir qué ofrecer. Nulo si ni siquiera hubo respuesta. */
export function problemCode(error: unknown): string | null {
  const code: unknown =
    error instanceof HttpErrorResponse
      ? (error.error as { readonly code?: unknown } | null)?.code
      : null;
  return typeof code === 'string' ? code : null;
}

/** Lo que salió mal, listo para mostrarse. La API ya lo dice en español. */
export function problemText(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 0) {
    return 'Sin internet. Intenta de nuevo.';
  }

  const title: unknown =
    error instanceof HttpErrorResponse
      ? (error.error as { readonly title?: unknown } | null)?.title
      : null;
  return typeof title === 'string' && title !== '' ? title : 'Algo falló. Intenta de nuevo.';
}
