/** Minutos completos desde ese momento. Nunca negativos, aunque los relojes no coincidan. */
export function minutesSince(at: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(at)) / 60_000));
}
