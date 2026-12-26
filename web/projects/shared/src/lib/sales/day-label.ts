import { SalesDay } from './state';

/** Fecha local de la tienda en ese momento: "2026-12-20". */
export function localDate(at: string, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(at));
  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${read('year')}-${read('month')}-${read('day')}`;
}

const MONTHS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

/** "26 dic", y "26 dic (2)" si ese día se abrió caja por segunda vez. */
export function dayLabel(day: Pick<SalesDay, 'labelDate' | 'sequence'>): string {
  const [, month, date] = day.labelDate.split('-').map(Number);
  const name = `${String(date)} ${MONTHS[month - 1]}`;
  return day.sequence > 1 ? `${name} (${String(day.sequence)})` : name;
}
