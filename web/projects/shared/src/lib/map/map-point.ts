/** Un lugar en el mapa. */
export interface MapPoint {
  readonly latitude: number;
  readonly longitude: number;
}

const NUMBER = String.raw`(-?\d{1,3}(?:\.\d+)?)`;

/** Cómo viene el punto en lo que copia Google Maps. Primero el del pin; el de la vista es solo aproximado. */
const SHAPES = [
  new RegExp(`!3d${NUMBER}!4d${NUMBER}`),
  new RegExp(String.raw`[?&](?:q|query|ll|destination|daddr)=(?:loc:)?${NUMBER},\s*\+?${NUMBER}`),
  new RegExp(`@${NUMBER},${NUMBER}`),
  new RegExp(String.raw`^\(?${NUMBER}[,\s]\s*${NUMBER}\)?$`),
];

/** Saca el punto de unas coordenadas o de un enlace de Google Maps. Nulo si ahí no viene. */
export function readMapPoint(text: string): MapPoint | null {
  const clean = decode(text.trim());
  for (const shape of SHAPES) {
    const found = shape.exec(clean);
    if (found !== null) {
      const [latitude, longitude] = [round(Number(found[1])), round(Number(found[2]))];
      return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
        ? { latitude, longitude }
        : null;
    }
  }

  return null;
}

/** Unos diez centímetros. Es lo que guarda la API. */
export function round(degrees: number): number {
  return Math.round(degrees * 1e6) / 1e6;
}

export function mapUrl({ latitude, longitude }: MapPoint): string {
  return `https://www.google.com/maps/search/?api=1&query=${String(latitude)},${String(longitude)}`;
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
