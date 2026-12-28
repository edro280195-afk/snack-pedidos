import { formatDuration, formatTime } from './format';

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

export interface ClockRange {
  readonly opensAt: string;
  readonly closesAt: string;
}

/** Las horas de un reloj viajan como "17:30" y se leen "5:30 p.m.". */
export const formatClock = (time: string): string => formatTime(`2000-01-01T${time}:00Z`, 'UTC');

const minuteOf = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/** Si termina antes de empezar, termina al día siguiente. Si es la misma hora, son 24 horas. */
export function minutesBetween(from: string, to: string): number {
  return (minuteOf(to) - minuteOf(from) + 1440) % 1440 || 1440;
}

/** "5:00 p.m. a 1:00 a.m.", y "24 horas" si no cierra. */
export function describeClockRange(from: string, to: string): string {
  return from === to ? '24 horas' : `${formatClock(from)} a ${formatClock(to)}`;
}

const LIST = new Intl.ListFormat('es-MX', { type: 'conjunction' });

/** "9:00 a.m. a 1:00 p.m. y 5:00 p.m. a 11:00 p.m.", o "No abre". */
export const describeOpenings = (ranges: readonly ClockRange[]): string =>
  ranges.length === 0
    ? 'No abre'
    : LIST.format(ranges.map(({ opensAt, closesAt }) => describeClockRange(opensAt, closesAt)));

/** "8 h, termina al día siguiente". */
export function describeLength(from: string, to: string): string {
  if (from === to) {
    return '24 horas';
  }

  const length = formatDuration(minutesBetween(from, to));
  if (to === '00:00') {
    return `${length}, hasta la medianoche`;
  }

  return to < from ? `${length}, termina al día siguiente` : length;
}
