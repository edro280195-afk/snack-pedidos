/** Sin acentos ni mayúsculas: "frappe" encuentra a "Frappé". */
export const plainText = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
