/** Dibujos para lo que todavía no tiene foto. La API solo acepta estos: rules/drawings.json. */
export const DRAWINGS = {
  tostitos: 'Tostitos',
  tostielote: 'Tostielote',
  papas: 'Papas',
  'elote-en-vaso': 'Elote en vaso',
  'elote-entero': 'Elote entero',
  maruchan: 'Maruchan',
  nachos: 'Nachos',
  fresas: 'Fresas',
  mango: 'Mango',
  'agua-fresca': 'Agua fresca',
  chamoyada: 'Chamoyada',
  frappe: 'Frappé',
} as const;

export type Drawing = keyof typeof DRAWINGS;

/** El color de fondo que hace resaltar cada dibujo. Son los `--sabor-…` de los estilos. */
const FLAVORS: Readonly<Record<Drawing, 'durazno' | 'elote' | 'cielo' | 'fresa' | 'menta'>> = {
  tostitos: 'durazno',
  tostielote: 'durazno',
  papas: 'durazno',
  'elote-en-vaso': 'elote',
  'elote-entero': 'elote',
  maruchan: 'cielo',
  nachos: 'cielo',
  fresas: 'fresa',
  mango: 'fresa',
  'agua-fresca': 'menta',
  chamoyada: 'menta',
  frappe: 'menta',
};

/** Cómo le dicen en la calle a cada antojo. Gana el primero que coincide. */
const NAMES: readonly (readonly [RegExp, Drawing])[] = [
  [/tosti ?elote/, 'tostielote'],
  [/tostito|dorito/, 'tostitos'],
  [/maruchan|ramen|\bsopas?\b/, 'maruchan'],
  [/nacho/, 'nachos'],
  [/esquite|elote.*(vaso|desgranado)/, 'elote-en-vaso'],
  [/elote/, 'elote-entero'],
  [/papa|taki|churrito|chicharr/, 'papas'],
  [/chamoyada|mangonada|raspado/, 'chamoyada'],
  [/frap|malteada|\bcafe\b/, 'frappe'],
  [/\baguas?\b|limonada|horchata|jamaica/, 'agua-fresca'],
  [/fresa/, 'fresas'],
  [/mango/, 'mango'],
];

/** El dibujo que se parece a su nombre. Si ninguno se parece, el de su categoría. */
export function drawingFor(name: string, category: string): string {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return NAMES.find(([pattern]) => pattern.test(plain))?.[1] ?? category;
}

/** Su fondo, listo para un estilo. */
export function flavorOf(drawing: string): string {
  return drawing in FLAVORS ? `var(--sabor-${FLAVORS[drawing as Drawing]})` : 'var(--agua-suave)';
}
