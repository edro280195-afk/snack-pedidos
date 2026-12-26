import { effect } from '@angular/core';

const SETTLE_MS = 350;

/**
 * Cuando algo se mueve de lugar, un toque que ya venía en camino caería en otro botón. Regresa si ya se puede tocar.
 *
 * @param places Cambia cuando la lista se reacomoda.
 */
export function settleGuard(places: () => string): () => boolean {
  let movedAt = 0;
  effect(() => {
    places();
    movedAt = performance.now();
  });
  return () => performance.now() - movedAt >= SETTLE_MS;
}
