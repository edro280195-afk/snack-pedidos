import { DestroyRef, inject } from '@angular/core';

/** Vuelve a pedir los datos cada cierto tiempo, y al regresar a la pantalla. Con la pantalla apagada no gasta datos. */
export function refreshWhileVisible(reload: () => void, everyMs: number): void {
  const reloadIfVisible = (): void => {
    if (document.visibilityState === 'visible') {
      reload();
    }
  };
  const timer = setInterval(reloadIfVisible, everyMs);
  document.addEventListener('visibilitychange', reloadIfVisible);
  inject(DestroyRef).onDestroy(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', reloadIfVisible);
  });
}
