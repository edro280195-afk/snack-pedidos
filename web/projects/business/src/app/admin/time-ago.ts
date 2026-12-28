const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = 2 * MINUTE;

/** Última señal de una pantalla, en palabras. */
export function timeAgo(instant: string | null, now: number): string {
  if (!instant) {
    return 'Sin señal todavía';
  }

  const elapsed = now - Date.parse(instant);
  return elapsed < NOW ? 'Conectada' : `Señal ${elapsedText(elapsed)}`;
}

/** "hace 5 min", "hace 3 h", "hace 2 d". */
export function elapsedText(elapsed: number): string {
  if (elapsed < NOW) {
    return 'ahora';
  }

  if (elapsed < HOUR) {
    return `hace ${String(Math.floor(elapsed / MINUTE))} min`;
  }

  return elapsed < DAY
    ? `hace ${String(Math.floor(elapsed / HOUR))} h`
    : `hace ${String(Math.floor(elapsed / DAY))} d`;
}
