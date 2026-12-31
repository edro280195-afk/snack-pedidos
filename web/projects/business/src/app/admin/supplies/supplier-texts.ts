import { WEEK } from 'shared';
import { AdminSupplier } from '../../api/types';

const LIST = new Intl.ListFormat('es-MX', { type: 'conjunction' });
const ENGLISH = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** El día de la semana en la ciudad de la tienda, no en la de quien consulta. */
export const weekdayIn = (timezone: string, now: Date): number =>
  ENGLISH.indexOf(
    new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(now),
  );

/** "Viene lunes y jueves" o, si es una tienda, "Vas lunes y jueves". */
export function describeVisits({ kind, visitDays }: AdminSupplier): string {
  const verb = kind === 'store' ? 'Vas' : 'Viene';
  if (visitDays.length === 7) {
    return `${verb} todos los días`;
  }

  const names = WEEK.filter((day) => visitDays.includes(day.number)).map((day) =>
    day.name.toLowerCase(),
  );
  return names.length === 0 ? 'Sin día fijo' : `${verb} ${LIST.format(names)}`;
}

export const todayText = ({ kind }: AdminSupplier): string =>
  kind === 'store' ? 'Hoy te toca ir' : 'Hoy viene';

/** Cómo llegar a la tienda. Con el pin, justo a la puerta; si no, se busca por su nombre. Nulo si no se sabe dónde queda. */
export const mapLink = ({ name, address, latitude, longitude }: AdminSupplier): string | null =>
  latitude !== null && longitude !== null
    ? `https://www.google.com/maps/dir/?api=1&destination=${String(latitude)},${String(longitude)}`
    : address &&
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${address}`)}`;

/** Abre el WhatsApp de quien toca, con el mensaje escrito. Un número de 10 dígitos es de México. */
export function whatsappLink(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const number = digits.length === 10 ? `52${digits}` : digits;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
