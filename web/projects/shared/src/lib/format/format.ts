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

/** Hora de la tienda, aunque se consulte desde otra ciudad: "5:02 p.m.". */
export function formatTime(at: string, timezone: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: timezone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(at));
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
