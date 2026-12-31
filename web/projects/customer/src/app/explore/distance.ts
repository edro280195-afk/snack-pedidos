import { MapPoint } from 'shared';

const EARTH_RADIUS_KM = 6371;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;

/** En línea recta. Se calcula aquí para no mandar a nadie dónde está el cliente. */
export function distanceKm(from: MapPoint, to: MapPoint): number {
  const latitude = radians(to.latitude - from.latitude);
  const longitude = radians(to.longitude - from.longitude);
  const chord =
    Math.sin(latitude / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(longitude / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(chord)));
}

/** "a 350 m", "a 1.2 km" o "a 14 km". */
export function distanceText(km: number): string {
  if (km < 0.975) {
    return `a ${String(Math.max(50, Math.round(km * 20) * 50))} m`;
  }

  return `a ${km < 9.95 ? String(Math.round(km * 10) / 10) : String(Math.round(km))} km`;
}
