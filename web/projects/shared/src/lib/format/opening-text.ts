import { localDate } from '../sales/day-label';
import { formatTime, weekdayName } from './format';

export interface Opening {
  readonly opensAt: string;
  readonly closesAt: string;
}

const DAY_MS = 86_400_000;

/** "la 1:00 a.m." o "las 5:00 p.m.". */
function clock(at: string, timezone: string): string {
  const time = formatTime(at, timezone);
  return `${time.startsWith('1:') ? 'la' : 'las'} ${time}`;
}

/** "hoy", "mañana" o "el martes". Con más de seis días ya no se sabe de cuál martes se habla. */
function dayName(at: string, timezone: string, now: number): string {
  const date = localDate(at, timezone);
  const today = localDate(new Date(now).toISOString(), timezone);
  const days = Math.round((Date.parse(date) - Date.parse(today)) / DAY_MS);
  if (days <= 1) {
    return days === 1 ? 'mañana' : 'hoy';
  }

  const weekday = weekdayName(date).toLowerCase();
  return days < 7 ? `el ${weekday}` : `el próximo ${weekday}`;
}

/** Hasta cuándo está abierto o cuándo abre, dicho como en la calle. Vacío si no hay nada próximo que decirle. */
export function openingText(
  upcoming: readonly Opening[],
  timezone: string,
  now: number,
): string | null {
  const next = upcoming.find(({ closesAt }) => Date.parse(closesAt) > now);
  if (!next) {
    return null;
  }

  if (Date.parse(next.opensAt) > now) {
    return `Abre ${dayName(next.opensAt, timezone, now)} a ${clock(next.opensAt, timezone)}`;
  }

  return Date.parse(next.closesAt) - now > DAY_MS
    ? 'Abierto todo el día'
    : `Abierto hasta ${clock(next.closesAt, timezone)}`;
}
