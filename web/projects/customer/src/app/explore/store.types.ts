import { Catalog, MapPoint, Opening } from 'shared';

/** Una tienda en la lista. */
export interface StoreCard {
  readonly slug: string;
  readonly name: string;
  readonly logoId: string | null;
  readonly photosUrl: string;
  readonly address: string;
  readonly state: string;
  readonly city: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly timezone: string;
  /** Tiene la caja abierta: hay alguien. */
  readonly attending: boolean;
  /** Lo que falta por abrir. Vacío si no puso su horario. */
  readonly upcoming: readonly Opening[];
  readonly highlights: readonly StoreHighlight[];
  /** Su foto de portada, si puso una. */
  readonly coverId: string | null;
  /** Lo más barato que tiene ahora. Nulo si no hay nada. */
  readonly fromPrice: number | null;
  /** Se le puede ordenar desde aquí y pasar a recoger. */
  readonly takesOrders: boolean;
}

/** Un pedazo de las tiendas de una zona. */
export interface StoreList {
  readonly stores: readonly FoundStore[];
  /** Cuántas coinciden con lo que buscó. */
  readonly total: number;
  /** Cuántas hay en la zona, busque lo que busque. Cero es que todavía no llegamos ahí. */
  readonly inZone: number;
  /** La de la tienda más cercana. Nulo si no hay ninguna. */
  readonly city: string | null;
  /** Los antojos que se consiguen en la zona. */
  readonly cravings: readonly string[];
}

export interface FoundStore {
  readonly store: StoreCard;
  /** Los antojos que coinciden con lo que buscó. */
  readonly matches: readonly string[];
}

/** Una tienda en el mapa. */
export interface StorePin {
  readonly slug: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly attending: boolean;
}

export interface StoreHighlight {
  readonly name: string;
  readonly photoId: string | null;
  readonly photoColor: string | null;
  readonly artKey: string;
}

export interface StorePageData {
  readonly store: StoreCard;
  /** Solo si el dueño quiere que le llamen. */
  readonly phone: string | null;
  /** Hay alguien en el mostrador para contestar lo que se ordene desde aquí. */
  readonly receiving: boolean;
  /** Solo lo que hay ahora. */
  readonly menu: Catalog;
}

/** Una dirección que encontró el buscador. */
export interface FoundPlace extends MapPoint {
  readonly title: string;
  /** Dónde está, para distinguirla de otra que se llame igual. */
  readonly detail: string;
}
