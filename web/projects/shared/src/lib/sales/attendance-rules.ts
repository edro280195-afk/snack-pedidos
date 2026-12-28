/** Las mismas cuentas de la API: SnackPedidos.Domain.Schedules.AttendanceRules. */
const MINUTE = 60_000;

/** Pasadas 16 horas ya no es alguien trabajando: se le olvidó registrar su salida. */
const LONGEST_SHIFT = 16 * 60 * MINUTE;

/** Desde qué hora está trabajando, o nulo si no ha entrado. */
export function workingSince(checkedInAt: string | null, now: number): string | null {
  return checkedInAt !== null && now - Date.parse(checkedInAt) < LONGEST_SHIFT ? checkedInAt : null;
}

/** Minutos entre las dos horas que se ven en pantalla: los segundos no cuentan. */
export function workedMinutes(from: string, to: string): number {
  const minute = (at: string): number => Math.floor(Date.parse(at) / MINUTE);
  return minute(to) - minute(from);
}
