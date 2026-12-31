const TONES = ['durazno', 'elote', 'cielo', 'fresa', 'menta'] as const;

/** El color de fondo de una tienda sin foto. Siempre el mismo, para que se reconozca de un vistazo. */
export function toneOf(slug: string): string {
  let sum = 7;
  for (let at = 0; at < slug.length; at++) {
    sum = (sum * 31 + slug.charCodeAt(at)) % 9973;
  }

  return `var(--sabor-${TONES[sum % TONES.length]})`;
}
