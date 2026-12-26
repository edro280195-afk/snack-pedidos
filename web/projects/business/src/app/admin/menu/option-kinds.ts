import { OptionGroupKind } from '../../api/types';

export const KINDS: readonly {
  readonly kind: OptionGroupKind;
  readonly name: string;
  readonly example: string;
}[] = [
  { kind: 'choice', name: 'Elegir uno', example: 'Chico o grande' },
  { kind: 'extra', name: 'Extras', example: 'Con más queso' },
  { kind: 'remove', name: 'Quitar', example: 'Sin chile' },
];
