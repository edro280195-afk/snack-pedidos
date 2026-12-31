import { DestroyRef, inject, Signal, signal } from '@angular/core';

/** Lo mismo que tarda la API en renovar la lista de tiendas. */
const REFRESH_MS = 60_000;

/**
 * Vuelve a leer cada minuto, pero solo mientras alguien ve la pantalla: guardada en la bolsa no gasta datos.
 *
 * @returns La hora, para lo que depende de ella aunque no haya nada nuevo.
 */
export function useRefresh(read: () => void): Signal<number> {
  const now = signal(Date.now());
  let last = Date.now();
  const refresh = (): void => {
    now.set(Date.now());
    if (document.visibilityState === 'visible' && Date.now() - last >= REFRESH_MS) {
      last = Date.now();
      read();
    }
  };
  const timer = setInterval(refresh, REFRESH_MS);
  document.addEventListener('visibilitychange', refresh);
  inject(DestroyRef).onDestroy(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', refresh);
  });
  return now;
}
