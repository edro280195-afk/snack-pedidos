import { formatMoney } from 'shared';
import { PageOrder } from './order-page.types';

/** Lo único que la mayoría viene a ver, en pocas palabras. */
export function headlineOf(order: PageOrder): string {
  switch (order.status) {
    case 'open':
      return order.ahead === 0
        ? '¡Sigues tú!'
        : order.ahead === 1
          ? '1 va antes que tú'
          : `${String(order.ahead)} van antes que tú`;
    case 'ready':
      return '¡Antojo listo!';
    case 'delivered':
      return 'Entregado. ¡Provecho!';
    case 'cancelled':
      return 'Pedido cancelado';
  }
}

/** Qué hacer ahora, si hay algo que hacer. */
export function hintOf(order: PageOrder): string | null {
  switch (order.status) {
    case 'ready':
      return order.balance > 0
        ? `Recógelo en el mostrador. Pagas ${formatMoney(order.balance)}.`
        : 'Recógelo en el mostrador.';
    case 'cancelled':
      return 'Si tienes dudas, pregunta en el mostrador.';
    default:
      return null;
  }
}

export type Step = 'done' | 'current' | 'pending';

/** Recibido, Preparando y Listo. Ya entregado, los tres están hechos. */
export function stepsOf(
  order: PageOrder,
): readonly { readonly name: string; readonly state: Step }[] {
  const reached =
    order.status === 'open' ? (order.started ? 1 : 0) : order.status === 'ready' ? 2 : 3;
  return ['Recibido', 'Preparando', 'Listo'].map((name, index) => ({
    name,
    state: index < reached ? 'done' : index === reached ? 'current' : 'pending',
  }));
}

export function paymentOf(order: PageOrder): string {
  if (order.balance > 0) {
    return `Pagas ${formatMoney(order.balance)} al recoger`;
  }

  return order.balance < 0 ? `Te devuelven ${formatMoney(-order.balance)}` : 'Ya está pagado';
}
