/** "Lupita Reyes" en elotes-luna → lupita.elotesluna. Quien da de alta puede cambiarlo. */
export function suggestUsername(name: string, slug: string): string {
  const first = name
    .trim()
    .split(/\s+/)[0]
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return first ? `${first}.${slug.replaceAll('-', '')}` : '';
}
