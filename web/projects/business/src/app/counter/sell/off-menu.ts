import { Catalog } from 'shared';
import { DraftLine } from './draft';

type Chosen = Pick<DraftLine, 'product' | 'options'>;

/** Lo que alguien quitó del menú mientras se tomaba el pedido. Así ya no se puede enviar. */
export function offMenu({ product, options }: Chosen, catalog: Catalog | undefined): string | null {
  if (catalog === undefined) {
    return null;
  }

  if (!catalog.products.some((one) => one.id === product.id)) {
    return 'Ya no está en el menú';
  }

  const known = new Set(
    catalog.optionGroups.flatMap((group) => group.options.map((option) => option.id)),
  );
  const lost = options.find((option) => !known.has(option.optionItemId));
  return lost ? `Ya no hay "${lost.name}"` : null;
}

/** Qué hacer con el primero, por su nombre: en un pedido largo no hay que adivinar cuál es. */
export function offMenuAdvice(
  lines: readonly Chosen[],
  catalog: Catalog | undefined,
): string | null {
  const line = lines.find((one) => offMenu(one, catalog) !== null);
  if (line === undefined) {
    return null;
  }

  const { id, name } = line.product;
  return catalog?.products.some((one) => one.id === id)
    ? `Cambia ${name}: una de sus opciones ya no está en el menú`
    : `Quita ${name}: ya no está en el menú`;
}
