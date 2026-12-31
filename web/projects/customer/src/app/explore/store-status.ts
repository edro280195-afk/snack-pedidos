import { MapPoint, openingText } from 'shared';
import { distanceKm } from './distance';
import { FoundStore, StoreCard } from './store.types';

export interface StoreStatus {
  readonly open: boolean;
  readonly text: string;
}

/** Abierta significa que hay alguien: está en su horario y ya abrió caja. Sin horario puesto, basta con la caja. */
export function statusOf(store: StoreCard, now: number): StoreStatus {
  const inHours = store.upcoming.some(
    ({ opensAt, closesAt }) => Date.parse(opensAt) <= now && Date.parse(closesAt) > now,
  );
  const open = store.attending && (inHours || store.upcoming.length === 0);
  const hours = openingText(store.upcoming, store.timezone, now);
  if (open) {
    return { open, text: hours ?? 'Abierto' };
  }

  return { open, text: inHours ? 'Todavía no abre' : (hours ?? 'Cerrado') };
}

/** Lo que se enseña de cada tienda en la lista. */
export interface ListedStore {
  readonly store: StoreCard;
  readonly status: StoreStatus;
  /** Los antojos que coinciden con lo que buscó. */
  readonly matches: readonly string[];
  /** Nulo si no sabemos dónde está el cliente. */
  readonly km: number | null;
}

export const listStore = (
  { store, matches }: FoundStore,
  here: MapPoint | null,
  now: number,
): ListedStore => ({
  store,
  matches,
  status: statusOf(store, now),
  km: here === null ? null : distanceKm(here, store),
});

/** Primero las abiertas; de esas, la más cercana. */
export const openFirst = (stores: readonly ListedStore[]): readonly ListedStore[] =>
  [...stores].sort(
    (one, other) =>
      Number(other.status.open) - Number(one.status.open) || (one.km ?? 0) - (other.km ?? 0),
  );
