/**
 * Copia un texto y dice si de verdad quedó copiado. Hay navegadores que no dejan: si se calla,
 * la persona pega lo que traía copiado de antes.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return copyLikeKeyboard(text);
  }
}

/** Lo mismo que Ctrl+C. No pide permiso, pero solo sirve justo después de un toque. */
function copyLikeKeyboard(text: string): boolean {
  let copied = false;
  const fill = (event: ClipboardEvent): void => {
    if (event.clipboardData) {
      event.clipboardData.setData('text/plain', text);
      event.preventDefault();
      copied = true;
    }
  };
  document.addEventListener('copy', fill, { capture: true, once: true });
  try {
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- Es lo único que queda cuando el navegador niega el permiso.
    return document.execCommand('copy') && copied;
  } catch {
    return false;
  } finally {
    document.removeEventListener('copy', fill, { capture: true });
  }
}
