/**
 * Deja un nombre o un motivo como se lee: sin saltos, tabuladores ni medios emojis, y con un solo espacio entre palabras.
 * Una venta que ya ocurrió no se rechaza por cómo pegaron el nombre. El servidor hace lo mismo.
 */
export function cleanText(text: string | null | undefined): string | null {
  const clean = (text ?? '')
    .replace(/[\p{Cs}\uFFFD]/gu, '')
    .replace(/[\s\p{Cc}\uFEFF]+/gu, ' ')
    .trim();
  return clean === '' ? null : clean;
}
