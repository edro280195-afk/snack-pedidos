import { AppProblem } from './problem';

/** Donde se escriben nombres y motivos. Los cambios del mostrador se arreglan solos, sin preguntar. */
const WRITING_ROUTES = ['/api/admin/', '/api/platform/businesses'];

/** Lo que nunca se confunde con un ataque: letras, números y lo que llevan un precio, una hora o un identificador. */
const SIGNS = /[^\p{L}\p{M}\p{N}\s.,:/_+@-]|--|\.\./u;

/**
 * El filtro que cuida al servidor puede confundir un texto con un ataque. Aquí se ve igual que una falla de red, pero
 * decir "Sin internet" no ayuda a nadie a guardar.
 */
export const BLOCKED_TEXT = new AppProblem(
  'blocked_text',
  'No se pudo guardar. Si escribiste signos raros, quítalos e intenta de nuevo.',
);

export function mayBeBlocked(url: string, body: unknown): boolean {
  return WRITING_ROUTES.some((route) => url.startsWith(route)) && hasSigns(body);
}

function hasSigns(value: unknown): boolean {
  if (typeof value === 'string') {
    return SIGNS.test(value);
  }

  return typeof value === 'object' && value !== null && Object.values(value).some(hasSigns);
}
