const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Última señal de una pantalla, en palabras. */
export function timeAgo(instant: string | null, now: number): string {
  if (!instant) {
    return 'Sin señal todavía';
  }

  const elapsed = now - Date.parse(instant);
  if (elapsed < 2 * MINUTE) {
    return 'Conectada';
  }

  if (elapsed < HOUR) {
    return `Señal hace ${String(Math.floor(elapsed / MINUTE))} min`;
  }

  return elapsed < DAY
    ? `Señal hace ${String(Math.floor(elapsed / HOUR))} h`
    : `Señal hace ${String(Math.floor(elapsed / DAY))} d`;
}
