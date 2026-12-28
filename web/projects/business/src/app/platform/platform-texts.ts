import { formatMoney } from 'shared';
import { elapsedText } from '../admin/time-ago';
import { fullDate, shortDate } from '../schedules/dates';
import { BusinessSummary, PlatformEntry } from './platform-types';

/** Las de México, con el nombre que reconoce la gente. */
export const TIMEZONES = [
  { id: 'America/Mexico_City', name: 'Centro (CDMX, Guadalajara, Puebla)' },
  { id: 'America/Monterrey', name: 'Noreste (Monterrey, Saltillo, Tampico)' },
  { id: 'America/Matamoros', name: 'Frontera noreste (Nuevo Laredo, Reynosa, Matamoros)' },
  { id: 'America/Cancun', name: 'Quintana Roo' },
  { id: 'America/Chihuahua', name: 'Chihuahua' },
  { id: 'America/Ciudad_Juarez', name: 'Ciudad Juárez' },
  { id: 'America/Mazatlan', name: 'Pacífico (Sinaloa, Nayarit, Baja California Sur)' },
  { id: 'America/Hermosillo', name: 'Sonora' },
  { id: 'America/Tijuana', name: 'Baja California (Tijuana, Mexicali)' },
] as const;

export const zoneName = (id: string): string =>
  TIMEZONES.find((zone) => zone.id === id)?.name ?? id;

export function planLine({ plan, lastDay, pausesOn }: BusinessSummary): string {
  const last = lastDay === null ? '' : fullDate(lastDay);
  switch (plan) {
    case 'practice':
      return lastDay === null ? 'No ha empezado su prueba' : `Practica. Pagado hasta el ${last}`;
    case 'trial':
      return `Gratis hasta el ${last}`;
    case 'active':
      return `Pagado hasta el ${last}`;
    case 'past_due':
      return `Venció el ${last}. Se pausa el ${pausesOn === null ? '' : shortDate(pausesOn)}`;
    case 'suspended':
      return 'No puede abrir caja';
  }
}

export function lastActivity(instant: string | null, now: number): string {
  return instant === null
    ? 'Sin actividad todavía'
    : `Activo ${elapsedText(now - Date.parse(instant))}`;
}

export function describeEntry(entry: PlatformEntry): string {
  switch (entry.kind) {
    case 'created':
      return 'Se dio de alta';
    case 'paid':
      return [
        entry.amount === null ? 'Pago' : `Pago de ${formatMoney(entry.amount)}`,
        entry.coveredUntil === null ? '' : ` hasta el ${fullDate(entry.coveredUntil)}`,
      ].join('');
    case 'suspended':
      return `En pausa: ${entry.detail ?? ''}`;
    case 'resumed':
      return 'Se reactivó';
    case 'owner_reset':
      return `Enlace de acceso para ${entry.detail ?? ''}`;
  }
}

/** "Elotes Doña Mari" → elotes-dona-mari. */
export const suggestSlug = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
