import { AdminSupplier } from '../../api/types';

/** La semana empieza en lunes, pero el 0 es domingo, como en la API. */
export const WEEK = [
  { number: 1, name: 'Lunes', short: 'Lun' },
  { number: 2, name: 'Martes', short: 'Mar' },
  { number: 3, name: 'Miércoles', short: 'Mié' },
  { number: 4, name: 'Jueves', short: 'Jue' },
  { number: 5, name: 'Viernes', short: 'Vie' },
  { number: 6, name: 'Sábado', short: 'Sáb' },
  { number: 0, name: 'Domingo', short: 'Dom' },
] as const;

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
