import { Catalog, ItemOption, OptionGroup, Product } from '../sales/state';
import { groupsOf } from './menu';

/** Las opciones con las que se agrega de un toque. Nada si primero hay que elegir algo, como el tamaño. */
export function quickChoice(
  product: Product,
  catalog: Catalog | undefined,
): readonly ItemOption[] | null {
  const groups = catalog ? groupsOf(product, catalog) : [];
  return groups.some((group) => group.kind === 'choice')
    ? null
    : readChoice(groups, defaultChoice(groups));
}

/** Lo más común ya viene elegido: "Agregar" basta. */
export function defaultChoice(groups: readonly OptionGroup[]): readonly string[] {
  return groups.flatMap((group) => {
    const marked = group.options.filter((option) => option.isDefault);
    const chosen = marked.length >= group.minSelect ? marked : group.options;
    return chosen.slice(0, marked.length || group.minSelect).map((option) => option.id);
  });
}

/** En "elegir uno" cambia; en los demás pone o quita, sin pasar de su máximo. */
export function toggleOption(
  group: OptionGroup,
  chosen: readonly string[],
  optionId: string,
): readonly string[] {
  const inGroup = new Set(group.options.map((option) => option.id));
  if (group.kind === 'choice') {
    return [...chosen.filter((id) => !inGroup.has(id)), optionId];
  }

  if (chosen.includes(optionId)) {
    return chosen.filter((id) => id !== optionId);
  }

  return isFull(group, chosen) ? chosen : [...chosen, optionId];
}

export function isFull(group: OptionGroup, chosen: readonly string[]): boolean {
  return (
    group.kind !== 'choice' &&
    group.options.filter((option) => chosen.includes(option.id)).length >= group.maxSelect
  );
}

/** Las opciones elegidas, siempre en el orden del menú y no en el que se tocaron. */
export function readChoice(
  groups: readonly OptionGroup[],
  chosen: readonly string[],
): readonly ItemOption[] {
  return groups.flatMap((group) =>
    group.options
      .filter((option) => chosen.includes(option.id))
      .map((option) => ({
        optionItemId: option.id,
        name: option.name,
        kind: group.kind,
        priceDelta: option.priceDelta,
      })),
  );
}
