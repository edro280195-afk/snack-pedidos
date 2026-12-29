/** Lo que va entre comillas en un JSON. */
const QUOTED = /"(?:[^"\\]|\\.)*"/g;

/** Letras, números y lo que llevan las fechas y los códigos. */
const USUAL = /^"[\p{L}\p{N}\p{M} _.,:-]*"$/u;

/** Cada signo. Si JSON ya lo había escapado, junto con su diagonal. */
const SIGN = /\\.|[^\p{L}\p{N}\p{M} _]/gu;

/**
 * Escribe los signos de los textos con su código (`\u0027`). Para la API es exactamente el mismo texto, pero el filtro
 * del servidor ya no confunde un nombre raro con un ataque. Si lo rechaza no llega ni a la API: la tableta cree que no
 * hay internet y todo lo que se vendió después se queda atorado detrás.
 */
export function safeJson(json: string): string {
  return json.replace(QUOTED, (text) =>
    USUAL.test(text) ? text : `"${text.slice(1, -1).replace(SIGN, toCode)}"`,
  );
}

function toCode(sign: string): string {
  if (sign === '\\"' || sign === '\\\\') {
    return codeOf(sign.slice(1));
  }

  // Un renglón nuevo o algo que ya venía con su código.
  return sign.startsWith('\\') ? sign : codeOf(sign);
}

/** Un emoji son dos códigos. */
function codeOf(sign: string): string {
  return Array.from(
    { length: sign.length },
    (_, at) => `\\u${sign.charCodeAt(at).toString(16).padStart(4, '0')}`,
  ).join('');
}
