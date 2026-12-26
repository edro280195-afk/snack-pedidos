import { IconName, PaymentMethod } from 'shared';

export const METHODS: readonly {
  readonly method: PaymentMethod;
  readonly name: string;
  readonly icon: IconName;
}[] = [
  { method: 'cash', name: 'Efectivo', icon: 'cash' },
  { method: 'card', name: 'Tarjeta', icon: 'card' },
  { method: 'transfer', name: 'Transferencia', icon: 'transfer' },
];

export function methodName(method: PaymentMethod): string {
  return METHODS.find((entry) => entry.method === method)?.name ?? '';
}
