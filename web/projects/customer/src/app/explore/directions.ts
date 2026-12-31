import { Phone } from '../notices/phone';

/** Abre la app de mapas que use cada quien: en Android pregunta cuál, en iPhone la suya y en computadora Google Maps. */
export function directionsUrl(
  store: { readonly name: string; readonly latitude: number; readonly longitude: number },
  phone: Phone,
): string {
  const point = `${String(store.latitude)},${String(store.longitude)}`;
  if (phone.isApple) {
    return `https://maps.apple.com/?daddr=${point}`;
  }

  return phone.isAndroid
    ? `geo:0,0?q=${point}(${encodeURIComponent(store.name)})`
    : `https://www.google.com/maps/dir/?api=1&destination=${point}`;
}
