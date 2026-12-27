import { App } from '@capacitor/app';

/** El botón Atrás de Android: cierra lo que esté encima, regresa una pantalla o deja la app en segundo plano. */
export async function listenBackButton(): Promise<void> {
  await App.addListener('backButton', ({ canGoBack }) => {
    const open = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
    if (open) {
      open.dispatchEvent(new Event('cancel', { cancelable: true }));
    } else if (canGoBack) {
      history.back();
    } else {
      void App.minimizeApp();
    }
  });
}
