import { Catalog, OptionGroup, OrderStatus, RequestState } from 'shared';

/** Lo que la API cuenta de un pedido a quien tiene su enlace. No trae nombres ni nada de otros pedidos. */
export interface OrderPageData {
  readonly serverTime: string;
  readonly store: Store;
  /** Nulo mientras la tienda no acepta lo que se ordenó desde la app. */
  readonly order: PageOrder | null;
  /** Lo que se ordenó desde la app, mientras no sea un pedido. */
  readonly pickup: PagePickup | null;
  /** A este cliente le va a llegar el aviso de este pedido. */
  readonly notices: boolean;
  readonly canAddMore: boolean;
  readonly menuRevision: number;
  /** Vacío si este celular ya tiene esa versión. */
  readonly menu: Catalog | null;
}

export interface Store {
  readonly name: string;
  readonly photosUrl: string;
  /** Con esta llave firma sus avisos esta tienda. Cada una tiene la suya. */
  readonly pushKey: string;
  /** Dónde se recoge. Solo en lo que se ordenó desde la app: los demás ya están ahí. */
  readonly place: StorePlace | null;
}

export interface StorePlace {
  readonly address: string;
  readonly city: string;
  readonly state: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly phone: string | null;
}

export type PickupStatus = 'pending' | 'accepted' | 'rejected' | 'expired' | 'cancelled';

export interface PagePickup {
  readonly status: PickupStatus;
  readonly customerName: string | null;
  /** Hasta cuándo puede contestar la tienda. */
  readonly expiresAt: string;
  readonly rejectReason: string | null;
  readonly total: number;
  readonly items: readonly PageItem[];
}

export interface PageOrder {
  readonly folio: number;
  readonly folioLetter: string | null;
  readonly status: OrderStatus;
  readonly ahead: number;
  readonly started: boolean;
  readonly readyAt: string | null;
  /** A qué hora dijo la tienda que estaría. Solo en lo que se ordenó desde la app. */
  readonly promisedAt: string | null;
  readonly total: number;
  /** Positivo: lo paga al recoger. Negativo: se lo devuelven. */
  readonly balance: number;
  readonly items: readonly PageItem[];
}

export interface PageItem {
  readonly id: string;
  readonly name: string;
  readonly photoId: string | null;
  readonly photoColor: string | null;
  readonly artKey: string;
  readonly unitPrice: number;
  readonly requestState: RequestState;
  readonly rejectReason: string | null;
  readonly options: readonly { readonly name: string; readonly kind: OptionGroup['kind'] }[];
}
