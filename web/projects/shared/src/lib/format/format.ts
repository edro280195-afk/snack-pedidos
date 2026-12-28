const WHOLE = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
const WITH_CENTS = new Intl.NumberFormat('es-MX', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "$1,250", y los centavos solo si los hay: "$20.50". */
export function formatMoney(amount: number): string {
  const absolute = Math.abs(amount);
  const text = Number.isInteger(absolute) ? WHOLE.format(absolute) : WITH_CENTS.format(absolute);
  return `${amount < 0 ? '−' : ''}$${text}`;
}

/** "7 h 5 min", "6 h" o "40 min". */
export function formatDuration(minutes: number): string {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  const parts = [hours > 0 ? `${String(hours)} h` : '', rest > 0 ? `${String(rest)} min` : ''];
  return parts.filter(Boolean).join(' ') || '0 min';
}

/** Hora de la tienda, aunque se consulte desde otra ciudad: "5:02 p.m.". */
export function formatTime(at: string, timezone: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: timezone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(at));
}

/** Fecha y hora de la tienda, para lo que no pasó ese día: "25 dic, 11:40 p.m.". */
export function formatDateTime(at: string, timezone: string): string {
  const parts = new Intl.DateTimeFormat('es-MX', {
    timeZone: timezone,
    day: 'numeric',
    month: 'short',
  }).formatToParts(new Date(at));
  const read = (type: 'day' | 'month'): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${read('day')} ${read('month')}, ${formatTime(at, timezone)}`;
}

const capitalize = (text: string): string =>
  text.charAt(0).toLocaleUpperCase('es-MX') + text.slice(1);

/** "2026-12" es "Diciembre 2026". */
export function monthName(month: string): string {
  const [year, number] = month.split('-').map(Number);
  const name = new Intl.DateTimeFormat('es-MX', { month: 'long', timeZone: 'UTC' }).format(
    Date.UTC(year, number - 1, 1),
  );
  return `${capitalize(name)} ${String(year)}`;
}

/** Día de la semana de una fecha: "2026-12-26" es "Sábado". */
export function weekdayName(date: string): string {
  return capitalize(
    new Intl.DateTimeFormat('es-MX', { weekday: 'long', timeZone: 'UTC' }).format(
      new Date(`${date}T00:00:00Z`),
    ),
  );
}
