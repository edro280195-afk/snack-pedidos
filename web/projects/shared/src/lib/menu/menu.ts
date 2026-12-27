import { unitPrice } from '../sales/money';
import { Catalog, ItemOption, OptionGroup, Product } from '../sales/state';

export function priceOf(product: Product, options: readonly ItemOption[]): number {
  return unitPrice(
    product.basePrice,
    options.map((option) => option.priceDelta),
  );
}

/** Los grupos de un producto, en el orden en que el dueño los puso. */
export function groupsOf(product: Product, catalog: Catalog): readonly OptionGroup[] {
  return product.optionGroupIds.flatMap(
    (id) => catalog.optionGroups.find((group) => group.id === id) ?? [],
  );
}
