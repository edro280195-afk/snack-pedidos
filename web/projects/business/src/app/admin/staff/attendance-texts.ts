import { formatDateTime } from 'shared';
import { AttendanceCorrection, AttendanceEntry } from '../../api/types';
import { clockAt } from '../../schedules/dates';

const ACTIONS = { added: 'la agregó', changed: 'la cambió', removed: 'la quitó' } as const;

/** "5:02 p.m. a 1:32 a.m.". */
export function describeEntry(
  { checkInAt, checkOutAt, state }: AttendanceEntry,
  timezone: string,
): string {
  const from = clockAt(timezone, checkInAt);
  if (checkOutAt !== null) {
    return `${from} a ${clockAt(timezone, checkOutAt)}`;
  }

  return state === 'working' ? `Desde las ${from}` : `Entró ${from}`;
}

/** Lo que hay que saber de esa asistencia, de lo más a lo menos urgente. */
export function entryTags(entry: AttendanceEntry): { text: string; attention: boolean }[] {
  if (entry.state === 'removed') {
    return [{ text: 'Quitada', attention: false }];
  }

  const latest = entry.corrections.at(0)?.kind;
  return [
    ...(entry.state === 'working' ? [{ text: 'Trabajando ahora', attention: false }] : []),
    ...(entry.state === 'missing_check_out' ? [{ text: 'Falta la salida', attention: true }] : []),
    ...(entry.unconfirmed ? [{ text: 'Sin confirmar', attention: true }] : []),
    ...(latest === 'added' ? [{ text: 'Agregada', attention: false }] : []),
    ...(latest === 'changed' ? [{ text: 'Corregida', attention: false }] : []),
  ];
}

/** Quién la cambió y qué decía antes. */
export function describeCorrection(
  correction: AttendanceCorrection,
  timezone: string,
): { title: string; before: string | null } {
  const title = `${correction.by} ${ACTIONS[correction.kind]} · ${formatDateTime(correction.at, timezone)}`;
  if (correction.previousCheckInAt === null) {
    return { title, before: null };
  }

  const from = formatDateTime(correction.previousCheckInAt, timezone);
  const until =
    correction.previousCheckOutAt === null
      ? ', sin salida'
      : ` a ${clockAt(timezone, correction.previousCheckOutAt)}`;
  return { title, before: `Antes: ${from}${until}` };
}
