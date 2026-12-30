import { formatMoney, optionLabel } from 'shared';
import { AdminOptionGroup, OptionGroupKind } from '../../api/types';

export const KINDS: readonly {
  readonly kind: OptionGroupKind;
  readonly name: string;
  readonly example: string;
}[] = [
  { kind: 'choice', name: 'Elegir uno', example: 'Chico o grande' },
  { kind: 'extra', name: 'Extras', example: 'Con más queso' },
  { kind: 'remove', name: 'Quitar', example: 'Sin chile' },
];

/** "Chico, Grande +$25". */
export const describeGroup = (group: AdminOptionGroup): string =>
  group.options
    .map((option) => {
      const name = optionLabel({ name: option.name, kind: group.kind });
      return option.priceDelta > 0 ? `${name} +${formatMoney(option.priceDelta)}` : name;
    })
    .join(', ');
