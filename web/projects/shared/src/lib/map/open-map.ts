import { InjectionToken } from '@angular/core';
import { MapPoint } from './map-point';

/** El pedazo de mapa que se está viendo. */
export interface MapArea {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
}

export interface MapPin extends MapPoint {
  readonly id: string;
  /** Va más apagado: ahorita no hay nadie. */
  readonly quiet: boolean;
  /** Va más grande y nunca se junta con otros. */
  readonly chosen?: boolean;
}

export interface MapView {
  readonly center: MapPoint;
  readonly area: MapArea;
  readonly zoom: number;
}

export interface MapSetup {
  readonly box: HTMLElement;
  readonly center: MapPoint;
  readonly zoom: number;
  /** Solo se mira: no se mueve ni atrapa el dedo que va bajando por la página. */
  readonly still: boolean;
  readonly moved: (view: MapView) => void;
  readonly picked: (id: string) => void;
}

/** Un mapa ya abierto. */
export interface LiveMap {
  show(center: MapPoint, zoom: number): void;
  setPins(pins: readonly MapPin[]): void;
  /** Dónde está quien lo ve. */
  setYou(point: MapPoint | null): void;
  zoomBy(steps: number): void;
  close(): void;
}

/** El mapa pesa más que el resto de la app: se baja solo cuando alguien va a ver uno. */
export const OPEN_MAP = new InjectionToken<(setup: MapSetup) => Promise<LiveMap>>('Abrir un mapa', {
  providedIn: 'root',
  factory: () => async (setup) => (await import('./maplibre')).openMap(setup),
});
