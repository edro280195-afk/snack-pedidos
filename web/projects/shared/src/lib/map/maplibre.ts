import {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  LayerSpecification,
  Map as Canvas,
  setWorkerUrl,
  StyleSpecification,
} from 'maplibre-gl';
import { MapPoint } from './map-point';
import { LiveMap, MapPin, MapSetup } from './open-map';

/** Mapa libre, hecho con los datos de OpenStreetMap. No pide llave ni cuenta las visitas. */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/bright';
const OPEN_TIMEOUT_MS = 20_000;
const PINS = 'tiendas';
const CHOSEN = 'elegida';
const YOU = 'aqui';
const [INK, ORANGE, QUIET, WHITE, BLUE] = ['#16213d', '#ff6a2b', '#8b9bb0', '#ffffff', '#2a3fe0'];

/** Lo que distrae de encontrar una tienda, o le hace competencia en su propio mapa. */
const HIDDEN_PLACES = [
  'parking',
  'bicycle_parking',
  'motorcycle_parking',
  'restaurant',
  'fast_food',
  'cafe',
  'ice_cream',
  'bar',
  'beer',
];

const IN_SPANISH: ExpressionSpecification = [
  'coalesce',
  ['get', 'name:es'],
  ['get', 'name:latin'],
  ['get', 'name'],
];

/** Se baja una sola vez por visita. */
let style: Promise<StyleSpecification> | null = null;

export async function openMap(setup: MapSetup): Promise<LiveMap> {
  setWorkerUrl(new URL('maplibre-gl-worker.mjs', document.baseURI).href);
  const map = new Canvas({
    container: setup.box,
    style: await readStyle(),
    center: toArray(setup.center),
    zoom: setup.zoom,
    minZoom: 3,
    maxZoom: 19,
    interactive: !setup.still,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    fadeDuration: 150,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();

  try {
    await opened(map);
    await addPins(map, setup);
  } catch (error) {
    map.remove();
    throw error;
  }

  const report = (): void => {
    const [center, area] = [map.getCenter(), map.getBounds()];
    setup.moved({
      center: { latitude: center.lat, longitude: center.lng },
      zoom: map.getZoom(),
      area: {
        west: Math.max(-180, area.getWest()),
        south: area.getSouth(),
        east: Math.min(180, area.getEast()),
        north: area.getNorth(),
      },
    });
  };
  map.on('moveend', report);
  report();

  return {
    show: (center, zoom) => {
      map.easeTo({ center: toArray(center), zoom, duration: 500 });
    },
    setPins: (pins) => {
      const [chosen, others] = [
        pins.filter((pin) => pin.chosen === true),
        pins.filter((pin) => pin.chosen !== true),
      ];
      void map.getSource<GeoJSONSource>(PINS)?.setData(toGeoJson(others));
      void map.getSource<GeoJSONSource>(CHOSEN)?.setData(toGeoJson(chosen));
    },
    setYou: (point) => {
      void map
        .getSource<GeoJSONSource>(YOU)
        ?.setData(toGeoJson(point === null ? [] : [{ ...point, id: YOU, quiet: false }]));
    },
    zoomBy: (steps) => {
      map.easeTo({ zoom: map.getZoom() + steps, duration: 250 });
    },
    close: () => {
      map.remove();
    },
  };
}

function opened(map: Canvas): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('El mapa tardó demasiado.'));
    }, OPEN_TIMEOUT_MS);
    // Con las calles ya listas para dibujarse. Esperar a que baje todo dejaría la pantalla vacía de más.
    map.once('style.load', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function readStyle(): Promise<StyleSpecification> {
  style ??= fetch(STYLE_URL, { signal: AbortSignal.timeout(OPEN_TIMEOUT_MS) })
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`El mapa respondió ${String(response.status)}.`);
      }

      const original = (await response.json()) as StyleSpecification;
      return { ...original, layers: original.layers.map(adapt) };
    })
    .catch((error: unknown) => {
      style = null; // Sin esto, un tropiezo dejaría sin mapa hasta recargar.
      throw error;
    });
  return style;
}

/** Los nombres en español y sin los lugares que distraen. */
function adapt(layer: LayerSpecification): LayerSpecification {
  if (layer.type !== 'symbol' || layer.layout?.['text-field'] === undefined) {
    return layer;
  }

  const isPlace = layer['source-layer'] === 'poi';
  const isRoadNumber = layer.id.includes('shield');
  return {
    ...layer,
    layout: isRoadNumber ? layer.layout : { ...layer.layout, 'text-field': IN_SPANISH },
    ...(isPlace && layer.filter !== undefined
      ? {
          filter: [
            'all',
            layer.filter,
            ['!', ['in', ['get', 'class'], ['literal', HIDDEN_PLACES]]],
          ] as FilterSpecification,
        }
      : {}),
  };
}

/** Las tiendas. Las que quedan encimadas se juntan en un número que se abre al tocarlo. */
async function addPins(map: Canvas, setup: MapSetup): Promise<void> {
  const [open, quiet] = await Promise.all([drawPin(ORANGE), drawPin(QUIET)]);
  map.addSource(YOU, { type: 'geojson', data: toGeoJson([]) });
  map.addLayer({
    id: 'alrededor',
    type: 'circle',
    source: YOU,
    paint: { 'circle-color': BLUE, 'circle-opacity': 0.18, 'circle-radius': 24 },
  });
  map.addLayer({
    id: 'aqui',
    type: 'circle',
    source: YOU,
    paint: {
      'circle-color': BLUE,
      'circle-radius': 9,
      'circle-stroke-color': WHITE,
      'circle-stroke-width': 3,
    },
  });
  map.addImage('pin', open, { pixelRatio: 2 });
  map.addImage('pin-quiet', quiet, { pixelRatio: 2 });
  map.addSource(PINS, {
    type: 'geojson',
    data: toGeoJson([]),
    cluster: true,
    clusterRadius: 44,
    clusterMaxZoom: 15,
  });
  map.addLayer({
    id: 'juntas',
    type: 'circle',
    source: PINS,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': INK,
      'circle-radius': ['step', ['get', 'point_count'], 22, 10, 27, 100, 33],
      'circle-stroke-color': WHITE,
      'circle-stroke-width': 3,
    },
  });
  map.addLayer({
    id: 'cuantas',
    type: 'symbol',
    source: PINS,
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 18,
      'text-allow-overlap': true,
    },
    paint: { 'text-color': WHITE },
  });
  map.addLayer({
    id: 'pines',
    type: 'symbol',
    source: PINS,
    filter: ['!', ['has', 'point_count']],
    layout: {
      'icon-image': ['case', ['get', 'quiet'], 'pin-quiet', 'pin'],
      'icon-anchor': 'bottom',
      'icon-allow-overlap': true,
      'symbol-sort-key': ['case', ['get', 'quiet'], 0, 1],
    },
  });

  map.addSource(CHOSEN, { type: 'geojson', data: toGeoJson([]) });
  map.addLayer({
    id: 'elegida',
    type: 'symbol',
    source: CHOSEN,
    layout: {
      'icon-image': ['case', ['get', 'quiet'], 'pin-quiet', 'pin'],
      'icon-anchor': 'bottom',
      'icon-allow-overlap': true,
      'icon-size': 1.45,
    },
  });

  if (setup.still) {
    return;
  }

  map.on('click', 'pines', ({ features }) => {
    const id: unknown = features?.[0]?.properties['id'];
    if (typeof id === 'string') {
      setup.picked(id);
    }
  });
  map.on('click', 'juntas', ({ features, lngLat }) => {
    const id: unknown = features?.[0]?.properties['cluster_id'];
    const source = map.getSource<GeoJSONSource>(PINS);
    if (typeof id === 'number' && source !== undefined) {
      void source.getClusterExpansionZoom(id).then((zoom) => {
        map.easeTo({ center: lngLat, zoom: zoom + 0.3 });
      });
    }
  });
  for (const layer of ['pines', 'juntas']) {
    map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
  }
}

/** El mismo pin de la app, dibujado al doble para que se vea nítido. */
async function drawPin(color: string): Promise<ImageData> {
  const [width, height] = [88, 108];
  const image = new Image(width, height);
  image.src = `data:image/svg+xml,${encodeURIComponent(pinSvg(color, width, height))}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  const pen = canvas.getContext('2d');
  if (pen === null) {
    throw new Error('Este navegador no puede dibujar el mapa.');
  }

  pen.drawImage(image, 0, 0, width, height);
  return pen.getImageData(0, 0, width, height);
}

const pinSvg = (color: string, width: number, height: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 44 54"><path d="M22 51C11 39 4 30 4 20.500a18 18 0 0 1 36 0C40 30 33 39 22 51z" fill="${color}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><circle cx="22" cy="20.500" r="7" fill="${WHITE}" stroke="${INK}" stroke-width="3"/></svg>`;

const toArray = ({ latitude, longitude }: MapPoint): [number, number] => [longitude, latitude];

const toGeoJson = (pins: readonly MapPin[]) => ({
  type: 'FeatureCollection' as const,
  features: pins.map((pin) => ({
    type: 'Feature' as const,
    geometry: { type: 'Point' as const, coordinates: toArray(pin) },
    properties: { id: pin.id, quiet: pin.quiet },
  })),
});
