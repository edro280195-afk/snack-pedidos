import { MapPoint } from 'shared';

/** Un lugar que encontró el buscador. */
export interface FoundPlace extends MapPoint {
  readonly title: string;
  /** Dónde está, para distinguirlo de otro que se llame igual. */
  readonly detail: string;
  /** Vacía si solo se sabe la ciudad. */
  readonly address: string;
  readonly city: string | null;
  readonly state: string | null;
  readonly kind: 'spot' | 'street' | 'area';
}

/** Alguien confirmó un punto en el mapa. */
export interface Placed {
  readonly point: MapPoint;
  /** Qué hay ahí. Nulo si no se sabe. */
  readonly place: FoundPlace | null;
  /** Lo eligió de la búsqueda, así que sus datos valen más que los que hubiera escritos. */
  readonly searched: boolean;
}
