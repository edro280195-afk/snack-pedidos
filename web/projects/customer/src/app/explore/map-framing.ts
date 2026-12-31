import { MapPoint } from 'shared';

/** Hacia dónde abre el mapa. */
export interface Framing {
  readonly center: MapPoint;
  readonly zoom: number;
}

const CLOSEST_ZOOM = 14;

/** Grados que se ven a lo ancho de un celular con el mapa completo. Cada acercamiento lo parte a la mitad. */
const PHONE_DEGREES = 250;

/** La persona en medio y, alrededor, esas tiendas. Con margen, para que ninguna quede debajo de los botones. */
export function frameAround(here: MapPoint, stores: readonly MapPoint[]): Framing {
  const farthest = Math.max(
    0,
    ...stores.map(({ latitude, longitude }) =>
      Math.max(Math.abs(latitude - here.latitude), Math.abs(longitude - here.longitude)),
    ),
  );
  const zoom = farthest === 0 ? CLOSEST_ZOOM : Math.log2(PHONE_DEGREES / (farthest * 2 * 1.5));
  return { center: here, zoom: Math.min(CLOSEST_ZOOM, zoom) };
}
