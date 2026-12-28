import { dayLabel, formatClock, weekdayName } from 'shared';

/** Los días van como texto ("2026-12-26"): así nunca los mueve la zona horaria de quien consulta. */
export function addDays(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export const weekDates = (monday: string): readonly string[] =>
  Array.from({ length: 7 }, (_, index) => addDays(monday, index));

/** "26 dic". */
export const shortDate = (date: string): string => dayLabel({ labelDate: date, sequence: 1 });

/** "28 feb 2027". Para lo que se paga por adelantado, que puede ser de otro año. */
export const fullDate = (date: string): string => `${shortDate(date)} ${date.slice(0, 4)}`;

/** Un mes después del 31 de enero es el último de febrero. */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const lastOfMonth = new Date(Date.UTC(year, month - 1 + months + 1, 0));
  lastOfMonth.setUTCDate(Math.min(day, lastOfMonth.getUTCDate()));
  return lastOfMonth.toISOString().slice(0, 10);
}

/** Qué día es en la tienda. */
export const todayIn = (timezone: string, now: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now);

/** "Sábado 26 dic". */
export const longDate = (date: string): string => `${weekdayName(date)} ${shortDate(date)}`;

/** "21 al 27 dic", y "28 dic al 3 ene" si cruza de mes. */
export function weekName(monday: string): string {
  const [from, to] = [shortDate(monday), shortDate(addDays(monday, 6))];
  const [day, month] = from.split(' ');
  return to.endsWith(month) ? `${day} al ${to}` : `${from} al ${to}`;
}

/** Hora de la tienda para un campo de hora: "17:02". */
export function clockIn(timezone: string, at: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(at));
}

export const clockAt = (timezone: string, at: string): string => formatClock(clockIn(timezone, at));
