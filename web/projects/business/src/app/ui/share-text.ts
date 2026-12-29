import { copyText } from 'shared';

/** El menú para compartir del teléfono. Si no tiene o no abre, se copia. */
export async function shareText(
  title: string,
  text: string,
): Promise<'shared' | 'copied' | 'failed'> {
  if ('share' in navigator) {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (error: unknown) {
      // Cerrar el menú sin elegir a nadie no es una falla.
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'shared';
      }
    }
  }

  return (await copyText(text)) ? 'copied' : 'failed';
}
