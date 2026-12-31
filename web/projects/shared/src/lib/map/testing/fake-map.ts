import { MapPoint } from '../map-point';
import { LiveMap, MapPin, MapSetup } from '../open-map';

/** Un mapa sin calles para las pruebas: recuerda qué le pidieron y se mueve cuando la prueba quiere. */
export class FakeMap {
  works = true;
  closed = 0;
  pins: readonly MapPin[] = [];
  you: MapPoint | null = null;
  readonly opened: MapSetup[] = [];
  readonly shown: { readonly center: MapPoint; readonly zoom: number }[] = [];

  readonly open = (setup: MapSetup): Promise<LiveMap> => {
    this.opened.push(setup);
    if (!this.works) {
      return Promise.reject(new Error('Sin mapa'));
    }

    return Promise.resolve({
      show: (center, zoom) => {
        this.shown.push({ center, zoom });
      },
      setPins: (pins) => {
        this.pins = pins;
      },
      setYou: (point) => {
        this.you = point;
      },
      zoomBy: () => undefined,
      close: () => {
        this.closed++;
      },
    });
  };

  /** Alguien arrastra el último mapa que se abrió. */
  move(center: MapPoint, wide = 0.01): void {
    this.opened.at(-1)?.moved({
      center,
      zoom: 12,
      area: {
        west: center.longitude - wide / 2,
        south: center.latitude - wide / 2,
        east: center.longitude + wide / 2,
        north: center.latitude + wide / 2,
      },
    });
  }
}
