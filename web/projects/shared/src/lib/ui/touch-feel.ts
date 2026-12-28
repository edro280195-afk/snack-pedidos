/**
 * Que cada tecla se sienta. Safari solo hunde los botones si la página escucha los toques; en Android, además, un golpecito
 * de 8 ms confirma el toque aunque el dedo tape el botón.
 */
export function feelTouches(options: { readonly vibrate: boolean }): void {
  document.addEventListener('touchstart', () => undefined, { passive: true });
  if (options.vibrate && 'vibrate' in navigator) {
    document.addEventListener(
      'pointerdown',
      (event) => {
        const key = event.target instanceof Element ? event.target.closest('.key, .button') : null;
        if (event.pointerType === 'touch' && key?.matches(':enabled, a') === true) {
          navigator.vibrate(8);
        }
      },
      { passive: true },
    );
  }
}
