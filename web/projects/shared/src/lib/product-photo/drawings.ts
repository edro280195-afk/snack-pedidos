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
