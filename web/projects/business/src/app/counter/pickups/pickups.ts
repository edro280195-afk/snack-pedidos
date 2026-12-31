import { Order, Pickup } from 'shared';

/** Los que todavía se pueden contestar. El que menos tiempo tiene va primero. */
export function waitingPickups(pickups: readonly Pickup[], now: number): readonly Pickup[] {
  return pickups
    .filter((pickup) => Date.parse(pickup.expiresAt) > now)
    .sort((one, other) => Date.parse(one.expiresAt) - Date.parse(other.expiresAt));
}

/** "4:32". Lo que falta para que se cancele solo. */
export function timeLeft(pickup: Pickup, now: number): string {
  const seconds = Math.max(0, Math.ceil((Date.parse(pickup.expiresAt) - now) / 1000));
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Al de la app se le prometió una hora. A los demás se les cuentan los minutos desde que ordenaron. */
export function isLate(order: Order, lateMinutes: number, now: number): boolean {
  const since = order.promisedAt ?? order.createdAt;
  const grace = order.promisedAt === null ? lateMinutes * 60_000 : 0;
  return now - Date.parse(since) >= grace;
}
