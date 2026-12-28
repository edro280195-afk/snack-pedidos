import { WEEK } from 'shared';
import { AdminSupplier } from '../../api/types';

const LIST = new Intl.ListFormat('es-MX', { type: 'conjunction' });
const ENGLISH = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** El día de la semana en la ciudad de la tienda, no en la de quien consulta. */
export const weekdayIn = (timezone: string, now: Date): number =>
  ENGLISH.indexOf(
    new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(now),
  );

/** "Viene lunes y jueves". */
export function describeVisits({ visitDays }: AdminSupplier): string {
  if (visitDays.length === 7) {
    return 'Viene todos los días';
  }

  const names = WEEK.filter((day) => visitDays.includes(day.number)).map((day) =>
    day.name.toLowerCase(),
  );
  return names.length === 0 ? 'Sin día fijo' : `Viene ${LIST.format(names)}`;
}

/** Abre el WhatsApp de quien toca, con el mensaje escrito. Un número de 10 dígitos es de México. */
export function whatsappLink(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const number = digits.length === 10 ? `52${digits}` : digits;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
