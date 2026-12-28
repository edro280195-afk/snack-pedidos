/** El menú para compartir del teléfono. Si no tiene, se copia. */
export async function shareText(
  title: string,
  text: string,
): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if ('share' in navigator) {
      await navigator.share({ title, text });
      return 'shared';
    }

    await (navigator as Navigator).clipboard.writeText(text);
    return 'copied';
  } catch (error: unknown) {
    // Cerrar el menú sin elegir a nadie no es una falla.
    const changedMind = error instanceof DOMException && error.name === 'AbortError';
    return changedMind ? 'shared' : 'failed';
  }
}
