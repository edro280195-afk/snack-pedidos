import { monthName } from 'shared';
import { DayRange } from '../../api/types';
import { addDays, longDate, shortDate, weekName } from '../../schedules/dates';

export const PERIODS = {
  dia: 'Día',
  semana: 'Semana',
  mes: 'Mes',
  prueba: 'Tu prueba',
} as const;

/** Como va en la dirección (?periodo=semana). */
export type Period = keyof typeof PERIODS;

export const readPeriod = (text: string | undefined): Period =>
  text !== undefined && text in PERIODS ? (text as Period) : 'dia';

const isDate = (text: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text));

export const readDate = (text: string | undefined): string | null =>
  text !== undefined && isDate(text) ? text : null;

/** Los días que abarca. Vacío si es la prueba y todavía no se sabe cuándo fue. */
export function rangeOf(period: Period, date: string, trial: DayRange | null): DayRange | null {
  switch (period) {
    case 'dia':
      return { from: date, to: date };
    case 'semana': {
      const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
      const monday = addDays(date, -weekday);
      return { from: monday, to: addDays(monday, 6) };
    }
    case 'mes':
      return { from: `${date.slice(0, 7)}-01`, to: addDays(moveMonth(date, 1), -1) };
    case 'prueba':
      return trial;
  }
}

/** Un día del periodo anterior (-1) o del siguiente (1). */
export function moveDate(period: Period, date: string, steps: 1 | -1): string {
  return period === 'mes'
    ? moveMonth(date, steps)
    : addDays(date, period === 'semana' ? steps * 7 : steps);
}

export function periodName(period: Period, range: DayRange): string {
  switch (period) {
    case 'dia':
      return longDate(range.from);
    case 'semana':
      return weekName(range.from);
    case 'mes':
      return monthName(range.from.slice(0, 7));
    case 'prueba':
      return `${shortDate(range.from)} al ${shortDate(range.to)}`;
  }
}

/** El día primero de ese mes, el anterior o el siguiente. */
function moveMonth(date: string, months: number): string {
  const [year, month] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
}
