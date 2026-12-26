/** "$1,250.50" y "1250,5" son precios válidos para quien escribe; al servidor va el número. */
export function readPrice(text: string): number {
  const clean = text
    .replace(/[$\s]/g, '')
    .replace(/,(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  return clean === '' ? Number.NaN : Number(clean);
}
